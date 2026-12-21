'use client';

import { Canvas, useFrame } from '@react-three/fiber';
import { Bounds, OrbitControls } from '@react-three/drei';
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Camera,
  ChevronLeft,
  ChevronRight,
  CircleHelp,
  ClipboardCheck,
  Copy,
  Download,
  Eye,
  FileText,
  Focus,
  MapPin,
  Maximize2,
  MousePointer2,
  Move3D,
  Pause,
  Pencil,
  Play,
  Plus,
  Repeat,
  RotateCcw,
  RotateCw,
  SkipBack,
  SkipForward,
  Sparkles,
  Star,
  StepBack,
  StepForward,
  Sun,
  Tag,
  Trash2,
  Upload,
  Volume2,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { annotationStudioDocumentSchema, type AnnotationStudioDocument } from '@/lib/types';
import { BrandLogo } from './brand-logo';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { OBJLoader } from 'three/examples/jsm/loaders/OBJLoader.js';
import { STLLoader } from 'three/examples/jsm/loaders/STLLoader.js';
import { PLYLoader } from 'three/examples/jsm/loaders/PLYLoader.js';
import { FBXLoader } from 'three/examples/jsm/loaders/FBXLoader.js';
import { ColladaLoader } from 'three/examples/jsm/loaders/ColladaLoader.js';
import { ThreeMFLoader } from 'three/examples/jsm/loaders/3MFLoader.js';
import { MTLLoader } from 'three/examples/jsm/loaders/MTLLoader.js';
import { unzipSync, zipSync, strToU8 } from 'fflate';
import { practiceModels } from '../lib/annotation-studio-practice-models';
import { AnnotationStudioGuide, type AnnotationGuideStep } from './annotation-studio-guide';
import {
  StudioAssistantPanel,
  type StudioAssistantApplyResult,
} from './annotation-studio-assistant';
import type { StudioAssistantAction, StudioAssistantRequest } from '@/lib/types';

type StudioDocument = AnnotationStudioDocument;
type Annotation = StudioDocument['annotations'][number];
type CreditDraft = NonNullable<StudioDocument['scene']['model_attribution']>;
type LoadedModel = { scene: THREE.Object3D; animations: THREE.AnimationClip[] };
type SurfaceHit = {
  position: THREE.Vector3;
  localPosition: THREE.Vector3;
  normal: THREE.Vector3;
  path: string[];
};
type ModelResources = Map<string, Blob>;
const annotationColors = ['#d95120', '#3979c5', '#5d9874', '#9a71b4', '#d1983b', '#57717b'];
type StudioProps = {
  document?: StudioDocument | null;
  title: string;
  mode: 'edit' | 'play';
  modelUrl?: string;
  modelFormat: string;
  onChange?: (document: StudioDocument, model: Blob, newModel: boolean) => void;
  onClose?: () => void;
};

function newId() {
  return crypto.randomUUID();
}

function initialDocument(title: string, filename: string | null, clips: THREE.AnimationClip[]) {
  const id = newId();
  const now = new Date().toISOString();
  return {
    id,
    author_name: null,
    scene: {
      id,
      title,
      description: null,
      model_url: '',
      model_format: 'glb' as const,
      model_original_name: filename,
      model_source: 'upload' as const,
      owner_id: null,
      org_id: null,
      ar_usdz_url: null,
      thumbnail_url: null,
      is_published: false as const,
      publish_slug: null,
      category: null,
      subcategory: null,
      default_language: 'en',
      supported_languages: ['en'],
      created_at: now,
      updated_at: now,
      approval_status: 'draft' as const,
      approval_requested_at: null,
      approval_decided_at: null,
      approval_decided_by: null,
      approval_note: null,
      animations: clips.map((clip, index) => ({
        name: clip.name || `Animation ${index + 1}`,
        duration: clip.duration,
        index,
      })),
      viewer_mode: 'guided' as const,
      default_animation_index: -1,
      animation_names: Object.fromEntries(clips.map((clip, index) => [String(index), clip.name])),
      autoplay_animation: false,
      idle_rotate_seconds: 0,
      default_view_azimuth_deg: null,
      default_view_polar_deg: null,
      light_position: { x: 3, y: 5, z: 4 },
      light_intensity: 3,
      ambient_intensity: 1.3,
    },
    annotations: [],
    translations: [],
    quiz: null,
    quizQuestions: [],
    thumbnail: null,
    updatedAt: now,
    guideDone: [],
  } satisfies StudioDocument;
}

function meshPath(object: THREE.Object3D) {
  const path: string[] = [];
  let current: THREE.Object3D | null = object;
  while (current) {
    if (current.name) path.unshift(current.name);
    current = current.parent;
  }
  return path.slice(-100);
}

function findByPath(root: THREE.Object3D, path?: string[] | null): THREE.Object3D | null {
  if (!path?.length) return null;
  const target = path.join('/');
  let match: THREE.Object3D | null = null;
  root.traverse((node) => {
    if (match) return;
    if (meshPath(node).join('/') === target) match = node;
  });
  return match;
}

/**
 * The assistant cannot see the scene, so it gets a catalogue of named parts: each mesh's path,
 * its share of the model's volume, and a coarse position. Tiny fragments are dropped.
 */
function partCatalogue(root: THREE.Object3D): StudioAssistantRequest['studio']['parts'] {
  root.updateMatrixWorld(true);
  const bounds = new THREE.Box3().setFromObject(root);
  const size = bounds.getSize(new THREE.Vector3());
  const total = Math.max(size.x * size.y * size.z, 1e-9);
  const center = bounds.getCenter(new THREE.Vector3());
  const seen = new Set<string>();
  const parts: StudioAssistantRequest['studio']['parts'] = [];
  root.traverse((node) => {
    if (!(node as THREE.Mesh).isMesh) return;
    const path = meshPath(node);
    const key = path.join('/');
    if (!path.length || seen.has(key)) return;
    seen.add(key);
    const box = new THREE.Box3().setFromObject(node);
    if (box.isEmpty()) return;
    const s = box.getSize(new THREE.Vector3());
    const c = box.getCenter(new THREE.Vector3());
    const share = Math.min(
      1,
      (Math.max(s.x, 1e-6) * Math.max(s.y, 1e-6) * Math.max(s.z, 1e-6)) / total,
    );
    const axis = (value: number, span: number, low: string, high: string) =>
      span <= 0 ? '' : value < -span / 6 ? low : value > span / 6 ? high : '';
    const where =
      [
        axis(c.y - center.y, size.y, 'bottom', 'top'),
        axis(c.z - center.z, size.z, 'back', 'front'),
        axis(c.x - center.x, size.x, 'left', 'right'),
      ]
        .filter(Boolean)
        .join(' ') || 'centre';
    parts.push({
      path: key.slice(0, 1000),
      name: (node.name || node.parent?.name || 'Unnamed part').slice(0, 300),
      size: Number(share.toFixed(4)),
      where,
    });
  });
  return parts.sort((a, b) => b.size - a.size).slice(0, 400);
}

/** Finds a visible point on a named part's surface, casting from outside the model toward it. */
function surfacePointForPart(root: THREE.Object3D, path: string): SurfaceHit | null {
  const node = findByPath(root, path.split('/'));
  if (!node) return null;
  root.updateMatrixWorld(true);
  const modelBox = new THREE.Box3().setFromObject(root);
  const modelCenter = modelBox.getCenter(new THREE.Vector3());
  const radius = Math.max(modelBox.getSize(new THREE.Vector3()).length(), 1e-3);
  const partCenter = new THREE.Box3().setFromObject(node).getCenter(new THREE.Vector3());
  const outward = partCenter.clone().sub(modelCenter);
  const directions = [
    outward.lengthSq() > 1e-8 ? outward.normalize() : new THREE.Vector3(0, 0.3, 1).normalize(),
    new THREE.Vector3(0, 0.3, 1).normalize(),
    new THREE.Vector3(0, 1, 0),
    new THREE.Vector3(1, 0, 0),
    new THREE.Vector3(-1, 0, 0),
    new THREE.Vector3(0, 0, -1),
    new THREE.Vector3(0, -1, 0),
  ];
  const raycaster = new THREE.Raycaster();
  for (const direction of directions) {
    const origin = partCenter.clone().addScaledVector(direction, radius * 2);
    raycaster.set(origin, direction.clone().negate());
    const hit = raycaster.intersectObject(node, true)[0];
    if (!hit) continue;
    const normal = hit.face?.normal
      ? hit.face.normal
          .clone()
          .applyMatrix3(new THREE.Matrix3().getNormalMatrix(hit.object.matrixWorld))
          .normalize()
      : direction.clone();
    return {
      position: hit.point.clone(),
      localPosition: hit.object.worldToLocal(hit.point.clone()),
      normal,
      path: meshPath(hit.object),
    };
  }
  return null;
}

async function exportGlb(scene: THREE.Object3D, animations: THREE.AnimationClip[]) {
  const value = await new GLTFExporter().parseAsync(scene, { binary: true, animations });
  if (!(value instanceof ArrayBuffer))
    throw new Error('The selected model could not be prepared as GLB.');
  return new Blob([value], { type: 'model/gltf-binary' });
}

async function sha256(value: string) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

async function sha256Bytes(value: Uint8Array) {
  const digest = await crypto.subtle.digest('SHA-256', value.slice().buffer);
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

function saveFile(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

async function parseModel(
  data: ArrayBuffer,
  format: string,
  basePath: string,
  resources: ModelResources = new Map(),
): Promise<LoadedModel> {
  const type = format.toLowerCase().replace(/^\./, '');
  const manager = new THREE.LoadingManager();
  const urls = new Map<string, string>();
  for (const [path, blob] of resources) {
    const url = URL.createObjectURL(blob);
    urls.set(path.replaceAll('\\', '/').toLowerCase(), url);
    urls.set(path.split(/[\\/]/).at(-1)!.toLowerCase(), url);
  }
  manager.setURLModifier((url) => {
    if (url.startsWith('data:') || url.startsWith('blob:')) return url;
    const clean = decodeURIComponent(url.split(/[?#]/)[0] ?? '')
      .replace(/^\.\//, '')
      .toLowerCase();
    return urls.get(clean) ?? urls.get(clean.split('/').at(-1) ?? '') ?? url;
  });
  const finish = (scene: THREE.Object3D, animations: THREE.AnimationClip[] = []): LoadedModel => {
    scene.userData.annotationStudioAssetUrls = Array.from(new Set(urls.values()));
    return { scene, animations };
  };
  if (type === 'glb' || type === 'gltf') {
    const gltf = await new GLTFLoader(manager).parseAsync(data, basePath);
    return finish(gltf.scene, gltf.animations);
  }
  if (type === 'obj') {
    const loader = new OBJLoader(manager);
    const material = [...resources.entries()].find(([path]) => path.toLowerCase().endsWith('.mtl'));
    if (material) {
      const creator = new MTLLoader(manager).parse(await material[1].text(), basePath);
      creator.preload();
      loader.setMaterials(creator);
    }
    return finish(loader.parse(new TextDecoder().decode(data)));
  }
  if (type === 'fbx') {
    const scene = new FBXLoader(manager).parse(data, basePath);
    return finish(scene, scene.animations ?? []);
  }
  if (type === 'stl' || type === 'ply') {
    const geometry = type === 'stl' ? new STLLoader().parse(data) : new PLYLoader().parse(data);
    if (!geometry.attributes.normal) geometry.computeVertexNormals();
    const mesh = new THREE.Mesh(
      geometry,
      new THREE.MeshStandardMaterial({ color: '#d8d2c8', metalness: 0.05, roughness: 0.72 }),
    );
    return finish(mesh);
  }
  if (type === 'dae') {
    const result = new ColladaLoader(manager).parse(new TextDecoder().decode(data), basePath);
    return finish(result.scene);
  }
  if (type === '3mf') return finish(new ThreeMFLoader(manager).parse(data));
  throw new Error(
    'This model format is not supported. Choose GLB, GLTF, OBJ, STL, PLY, FBX, DAE or 3MF.',
  );
}

function SurfaceModel({
  scene,
  animations,
  annotation,
  animationIndex,
  playbackSpeed = 1,
  animationPaused = false,
  animationLoop = true,
  seekRequest,
  onAnimationTime,
  showAnnotations = true,
  onSurface,
  selectedId,
  placing,
  readOnly,
  interactiveSurface = false,
  controlsRef,
  ambientIntensity,
  keyIntensity,
  lightPosition = { x: 4, y: 6, z: 5 },
  autoRotate = false,
  cameraTargetKey,
  pinRefs,
  labelDisplayMode = 'callouts',
}: {
  scene: THREE.Object3D;
  animations: THREE.AnimationClip[];
  annotation: Annotation[];
  animationIndex: number;
  playbackSpeed?: number;
  animationPaused?: boolean;
  animationLoop?: boolean;
  seekRequest?: { time: number; seq: number } | null;
  onAnimationTime?: (time: number) => void;
  showAnnotations?: boolean;
  onSurface: (hit: SurfaceHit) => void;
  selectedId: string;
  placing: boolean;
  readOnly: boolean;
  interactiveSurface?: boolean;
  controlsRef?: React.RefObject<React.ComponentRef<typeof OrbitControls> | null>;
  ambientIntensity: number;
  keyIntensity: number;
  lightPosition?: { x: number; y: number; z: number };
  autoRotate?: boolean;
  cameraTargetKey?: string;
  pinRefs: React.MutableRefObject<PinOverlayRefs>;
  labelDisplayMode?: LabelDisplayMode;
}) {
  const mixer = useMemo(() => new THREE.AnimationMixer(scene), [scene]);
  const effect = selectedId ? annotation.find((item) => item.id === selectedId) : undefined;
  const sceneCenter = useMemo(
    () => new THREE.Box3().setFromObject(scene).getCenter(new THREE.Vector3()),
    [scene],
  );
  const lastSeekSeq = useRef(-1);
  const lastTimeReport = useRef(0);
  const pointerDownPos = useRef<{ x: number; y: number } | null>(null);
  const activeAnimation = animationPaused
    ? -1
    : effect && (effect.trigger_animation_index ?? -1) >= 0
      ? effect.trigger_animation_index!
      : animationIndex;
  const activeClip = activeAnimation >= 0 ? animations[activeAnimation] : undefined;

  useEffect(() => {
    mixer.stopAllAction();
    if (activeClip) {
      const action = mixer.clipAction(activeClip).reset();
      if ((effect && !effect.loop_animation) || (!effect && !animationLoop)) {
        action.setLoop(THREE.LoopOnce, 1).clampWhenFinished = true;
      } else {
        action.setLoop(THREE.LoopRepeat, Infinity);
      }
      action.play();
    }
    return () => {
      mixer.stopAllAction();
    };
  }, [activeClip, effect?.id, effect?.loop_animation, animationLoop, mixer]);

  useFrame((state, delta) => {
    mixer.timeScale = playbackSpeed;
    if (seekRequest && seekRequest.seq !== lastSeekSeq.current) {
      lastSeekSeq.current = seekRequest.seq;
      if (animations.length) {
        if (activeAnimation < 0) {
          // Allow scrubbing while paused by briefly binding the first clip.
          const previewClip = animations[0];
          if (previewClip) {
            const action = mixer.clipAction(previewClip);
            action.play();
            mixer.setTime(seekRequest.time);
            action.paused = true;
          }
        } else {
          mixer.setTime(seekRequest.time);
        }
      }
    }
    if (activeClip) {
      mixer.update(Math.min(delta, 0.1));
      if (onAnimationTime && state.clock.elapsedTime - lastTimeReport.current > 0.15) {
        lastTimeReport.current = state.clock.elapsedTime;
        const duration = activeClip.duration || 0;
        const raw = mixer.time;
        const displayTime =
          duration > 0
            ? animationLoop || (effect && effect.loop_animation)
              ? raw % duration
              : Math.min(raw, duration)
            : 0;
        onAnimationTime(displayTime);
      }
    }
  });

  const effectObject = useMemo(
    () => (effect ? findByPath(scene, effect.mesh_path) : null),
    [effect?.id, effect?.mesh_path, scene],
  );
  const baseScales = useRef(new Map<THREE.Object3D, THREE.Vector3>());
  const basePositions = useRef(new Map<THREE.Object3D, THREE.Vector3>());

  useEffect(() => {
    const materials: THREE.Material[] = [];
    baseScales.current.clear();
    basePositions.current.clear();
    scene.traverse((node) => {
      if (!(node instanceof THREE.Mesh)) return;
      baseScales.current.set(node, node.scale.clone());
      basePositions.current.set(node, node.position.clone());
      const original = Array.isArray(node.material) ? node.material : [node.material];
      const cloned = original.map((material) => {
        const copy = material.clone();
        if (copy instanceof THREE.MeshStandardMaterial || copy instanceof THREE.MeshPhongMaterial) {
          copy.userData.annotationStudioOriginalColor = copy.color.clone();
          copy.userData.annotationStudioOriginalOpacity = copy.opacity;
          copy.userData.annotationStudioOriginalTransparent = copy.transparent;
        }
        materials.push(copy);
        return copy;
      });
      node.material = Array.isArray(node.material) ? cloned : cloned[0]!;
    });
    return () => materials.forEach((material) => material.dispose());
  }, [scene]);

  // Apply material / explode state only when selection or effect changes (not every frame).
  useEffect(() => {
    const mode = effect?.visual_effect ?? 'none';
    const targetUuid = effectObject?.uuid ?? null;
    scene.traverse((node) => {
      const base = baseScales.current.get(node);
      if (base) node.scale.copy(base);
      const basePosition = basePositions.current.get(node);
      if (basePosition) {
        node.position.copy(basePosition);
        if (
          mode === 'explode' &&
          node instanceof THREE.Mesh &&
          targetUuid &&
          node.uuid === targetUuid
        ) {
          const world = node.getWorldPosition(new THREE.Vector3());
          const direction = world.clone().sub(sceneCenter);
          if (direction.lengthSq() > 0.0001) direction.normalize();
          else direction.set(0, 1, 0);
          const parent = node.parent;
          if (parent) {
            const localOffset = parent.worldToLocal(world.add(direction.multiplyScalar(0.85)));
            node.position.copy(localOffset);
          } else node.position.add(direction.multiplyScalar(0.85));
        }
      }
      if (!(node instanceof THREE.Mesh)) return;
      const isEffectTarget = !!targetUuid && node.uuid === targetUuid;
      const ghost =
        mode === 'xray' ||
        ((mode === 'isolate' || mode === 'explode') && !!targetUuid && !isEffectTarget);
      const materials = Array.isArray(node.material) ? node.material : [node.material];
      materials.forEach((material) => {
        if (
          material instanceof THREE.MeshStandardMaterial ||
          material instanceof THREE.MeshPhongMaterial
        ) {
          const origOpacity =
            (material.userData.annotationStudioOriginalOpacity as number | undefined) ?? 1;
          const origTransparent =
            (material.userData.annotationStudioOriginalTransparent as boolean | undefined) ?? false;
          material.transparent = ghost ? true : origTransparent;
          material.opacity = ghost ? (mode === 'xray' ? 0.28 : 0.18) : origOpacity;
          material.depthWrite = !ghost;
          material.needsUpdate = true;
          const originalColor = material.userData.annotationStudioOriginalColor as
            THREE.Color | undefined;
          if (mode === 'isolate' && targetUuid && !isEffectTarget) material.color.set('#b7b1a7');
          else if (originalColor) material.color.copy(originalColor);
        }
      });
    });
  }, [effect?.visual_effect, effectObject?.uuid, scene, sceneCenter]);

  // Only pulse scales continuously in useFrame.
  useFrame(({ clock }) => {
    if (effect?.visual_effect !== 'pulse' || !effectObject) return;
    const base = baseScales.current.get(effectObject);
    if (!base) return;
    const factor = 1 + Math.sin(clock.elapsedTime * 4) * 0.055;
    effectObject.scale.copy(base).multiplyScalar(factor);
  });

  const handlePointerDown = (event: { clientX: number; clientY: number }) => {
    pointerDownPos.current = { x: event.clientX, y: event.clientY };
  };

  const handleSurface = (event: {
    clientX: number;
    clientY: number;
    stopPropagation: () => void;
    point: THREE.Vector3;
    face?: THREE.Face | null;
    object: THREE.Object3D;
  }) => {
    if (readOnly && !placing && !interactiveSurface) return;
    const start = pointerDownPos.current;
    pointerDownPos.current = null;
    if (start && Math.hypot(event.clientX - start.x, event.clientY - start.y) > 6) {
      // User was dragging to orbit, not clicking to place a label.
      return;
    }
    event.stopPropagation();
    const normal = event.face?.normal
      ? event.face.normal
          .clone()
          .applyMatrix3(new THREE.Matrix3().getNormalMatrix(event.object.matrixWorld))
          .normalize()
      : new THREE.Vector3(0, 1, 0);
    onSurface({
      position: event.point.clone(),
      localPosition: event.object.worldToLocal(event.point.clone()),
      normal,
      path: meshPath(event.object),
    });
  };

  return (
    <>
      <ambientLight intensity={ambientIntensity} />
      <directionalLight
        position={[lightPosition.x, lightPosition.y, lightPosition.z]}
        intensity={keyIntensity}
      />
      <directionalLight position={[-4, 1, -3]} intensity={1.2} color="#f5bb8e" />
      <Bounds key={cameraTargetKey} fit margin={1.45}>
        <primitive object={scene} onPointerDown={handlePointerDown} onClick={handleSurface} />
      </Bounds>
      {/* Pure 2D screen-space projection for HTML 3D callouts & SVG leader lines — zero React 19 root conflicts! */}
      {showAnnotations && annotation.length > 0 && (
        <PinProjector
          scene={scene}
          annotations={annotation}
          selectedId={selectedId}
          displayMode={labelDisplayMode}
          pinRefs={pinRefs}
        />
      )}
      <OrbitControls
        ref={controlsRef}
        makeDefault
        enableDamping
        dampingFactor={0.08}
        autoRotate={autoRotate}
        autoRotateSpeed={0.65}
      />
    </>
  );
}

type LabelDisplayMode = 'callouts' | 'pins' | 'active';

type PinOverlayRefs = {
  dots: Map<string, HTMLButtonElement>;
  cards: Map<string, HTMLButtonElement>;
  lines: Map<string, SVGPolylineElement>;
  elbows: Map<string, SVGCircleElement>;
  cardWidths: Map<string, number>;
  sides: Map<string, 'left' | 'right'>;
  hoveredId: string;
};

function createPinOverlayRefs(): PinOverlayRefs {
  return {
    dots: new Map(),
    cards: new Map(),
    lines: new Map(),
    elbows: new Map(),
    cardWidths: new Map(),
    sides: new Map(),
    hoveredId: '',
  };
}

/**
 * Projects every annotation's exact 3D surface anchor onto the sibling HTML/SVG overlay.
 *
 * In `callouts` mode (default on desktop viewports), cards are sorted vertically and
 * stacked neatly in left/right gutters with collision avoidance + orthogonal SVG leader
 * lines so the 3D model stays clear and NO labels ever overlap each other.
 */
function PinProjector({
  scene,
  annotations,
  selectedId,
  displayMode,
  pinRefs,
}: {
  scene: THREE.Object3D;
  annotations: Annotation[];
  selectedId: string;
  displayMode: LabelDisplayMode;
  pinRefs: React.MutableRefObject<PinOverlayRefs>;
}) {
  const worldPos = useRef(new THREE.Vector3());
  const projected = useRef(new THREE.Vector3());
  const worldNormal = useRef(new THREE.Vector3());
  const toCamera = useRef(new THREE.Vector3());
  const anchors = useMemo(() => {
    const map = new Map<string, THREE.Object3D>();
    for (const item of annotations) {
      if (item.mesh_local_position && item.mesh_path?.length) {
        const node = findByPath(scene, item.mesh_path);
        if (node) map.set(item.id, node);
      }
    }
    return map;
  }, [annotations, scene]);

  useEffect(() => {
    pinRefs.current.cardWidths.clear();
  }, [annotations, displayMode, pinRefs]);

  useFrame(({ camera, size }) => {
    const refs = pinRefs.current;
    const effectiveMode: LabelDisplayMode =
      displayMode === 'callouts' && (size.width < 520 || annotations.length > 14)
        ? 'pins'
        : displayMode;

    const CARD_H = 34;
    const GAP = 8;
    const STEP = CARD_H + GAP;
    const GUTTER_X = 16;
    const SAFE_TOP = 64;
    const SAFE_BOTTOM = Math.max(SAFE_TOP + CARD_H + 12, size.height - 62);
    const centerX = size.width * 0.5;
    const hoveredId = refs.hoveredId;

    type ProjectedPin = {
      id: string;
      ax: number;
      ay: number;
      side: 'left' | 'right';
      back: boolean;
      selected: boolean;
      hovered: boolean;
      cardY: number;
    };

    const visibleItems: ProjectedPin[] = [];

    for (const item of annotations) {
      const dot = refs.dots.get(item.id);
      const card = refs.cards.get(item.id);
      const line = refs.lines.get(item.id);
      const elbow = refs.elbows.get(item.id);

      const pos = worldPos.current.set(item.position.x, item.position.y, item.position.z);
      const anchor = anchors.get(item.id);
      if (anchor && item.mesh_local_position) {
        anchor.updateWorldMatrix(true, false);
        pos.set(item.mesh_local_position.x, item.mesh_local_position.y, item.mesh_local_position.z);
        anchor.localToWorld(pos);
      }
      const ndc = projected.current.copy(pos).project(camera);
      const inFront = ndc.z >= -1 && ndc.z <= 1;
      const ax = (ndc.x * 0.5 + 0.5) * size.width;
      const ay = (-ndc.y * 0.5 + 0.5) * size.height;
      const inBounds = ax >= -40 && ax <= size.width + 40 && ay >= -40 && ay <= size.height + 40;
      const selected = selectedId === item.id;
      const hovered = hoveredId === item.id;

      const hiddenByMode = effectiveMode === 'active' && !selected;
      if (!inFront || !inBounds || hiddenByMode) {
        if (dot) dot.dataset.visible = 'false';
        if (card) card.dataset.visible = 'false';
        if (line) line.dataset.visible = 'false';
        if (elbow) elbow.dataset.visible = 'false';
        continue;
      }

      let back = false;
      if (!selected && !hovered && item.normal) {
        worldNormal.current.set(item.normal.x, item.normal.y, item.normal.z).normalize();
        toCamera.current.subVectors(camera.position, pos).normalize();
        back = worldNormal.current.dot(toCamera.current) < -0.25;
      }

      // Hysteresis avoids flicker when an anchor crosses viewport center while orbiting.
      const prevSide = refs.sides.get(item.id);
      let side: 'left' | 'right';
      if (prevSide && Math.abs(ax - centerX) < 38) side = prevSide;
      else side = ax < centerX ? 'left' : 'right';
      refs.sides.set(item.id, side);

      visibleItems.push({ id: item.id, ax, ay, side, back, selected, hovered, cardY: ay });
    }

    if (effectiveMode === 'callouts') {
      const resolveColumn = (items: ProjectedPin[], side: 'left' | 'right') => {
        if (!items.length) return;
        items.sort((a, b) => a.ay - b.ay);
        // Forward pass: push overlapping cards downward.
        let cursor = SAFE_TOP;
        for (const item of items) {
          const desired = Math.max(SAFE_TOP, item.ay - CARD_H * 0.5);
          item.cardY = Math.max(desired, cursor);
          cursor = item.cardY + STEP;
        }
        // Backward pass: keep the column inside the bottom safe margin.
        const maxBottom = SAFE_BOTTOM - CARD_H;
        const last = items[items.length - 1]!;
        if (last.cardY > maxBottom) {
          last.cardY = maxBottom;
          for (let i = items.length - 2; i >= 0; i--) {
            const next = items[i + 1]!;
            const curr = items[i]!;
            if (curr.cardY > next.cardY - STEP) curr.cardY = next.cardY - STEP;
          }
          // Final clamp against top safe margin.
          if (items[0]!.cardY < SAFE_TOP) {
            let floor = SAFE_TOP;
            for (const item of items) {
              item.cardY = Math.max(item.cardY, floor);
              floor = item.cardY + STEP;
            }
          }
        }

        for (const item of items) {
          const dot = refs.dots.get(item.id);
          const card = refs.cards.get(item.id);
          const line = refs.lines.get(item.id);
          const elbow = refs.elbows.get(item.id);
          const active = item.selected || item.hovered;
          const backAttr = item.back ? 'true' : 'false';
          const hoveredAttr = item.hovered ? 'true' : 'false';

          if (dot) {
            dot.dataset.visible = 'true';
            dot.dataset.back = backAttr;
            dot.dataset.hovered = hoveredAttr;
            dot.style.transform = `translate3d(${item.ax.toFixed(1)}px, ${item.ay.toFixed(1)}px, 0)`;
          }

          let cardW = refs.cardWidths.get(item.id);
          if (card && !cardW) {
            cardW = Math.min(206, Math.max(88, card.offsetWidth || 140));
            refs.cardWidths.set(item.id, cardW);
          }
          cardW = cardW ?? 140;

          const cardX = side === 'left' ? GUTTER_X : size.width - GUTTER_X;
          const edgeX = side === 'left' ? GUTTER_X + cardW : size.width - GUTTER_X - cardW;
          const midY = item.cardY + CARD_H * 0.5;
          const elbowX =
            side === 'left' ? Math.min(item.ax - 4, edgeX + 20) : Math.max(item.ax + 4, edgeX - 20);
          const validElbow =
            (side === 'left' && item.ax > edgeX + 8) || (side === 'right' && item.ax < edgeX - 8);

          if (card) {
            card.dataset.visible = 'true';
            card.dataset.back = backAttr;
            card.dataset.hovered = hoveredAttr;
            card.dataset.side = side;
            card.dataset.mode = 'callouts';
            card.style.transform =
              side === 'left'
                ? `translate3d(${cardX.toFixed(1)}px, ${item.cardY.toFixed(1)}px, 0)`
                : `translate3d(${cardX.toFixed(1)}px, ${item.cardY.toFixed(1)}px, 0) translateX(-100%)`;
          }

          if (line) {
            line.dataset.visible = 'true';
            line.dataset.back = backAttr;
            line.dataset.active = active ? 'true' : 'false';
            line.setAttribute(
              'points',
              validElbow
                ? `${edgeX.toFixed(1)},${midY.toFixed(1)} ${elbowX.toFixed(1)},${midY.toFixed(1)} ${item.ax.toFixed(1)},${item.ay.toFixed(1)}`
                : `${edgeX.toFixed(1)},${midY.toFixed(1)} ${item.ax.toFixed(1)},${item.ay.toFixed(1)}`,
            );
          }

          if (elbow) {
            elbow.dataset.visible = 'true';
            elbow.dataset.back = backAttr;
            elbow.dataset.active = active ? 'true' : 'false';
            elbow.setAttribute('cx', edgeX.toFixed(1));
            elbow.setAttribute('cy', midY.toFixed(1));
          }
        }
      };

      resolveColumn(
        visibleItems.filter((item) => item.side === 'left'),
        'left',
      );
      resolveColumn(
        visibleItems.filter((item) => item.side === 'right'),
        'right',
      );
      return;
    }

    // `pins` or `active` mode: numbered anchor dots right on the 3D surface;
    // the active/hovered annotation floats a crisp leader + card above its point.
    for (const item of visibleItems) {
      const dot = refs.dots.get(item.id);
      const card = refs.cards.get(item.id);
      const line = refs.lines.get(item.id);
      const elbow = refs.elbows.get(item.id);
      const active = item.selected || item.hovered;
      const backAttr = item.back ? 'true' : 'false';
      const hoveredAttr = item.hovered ? 'true' : 'false';

      if (dot) {
        dot.dataset.visible = 'true';
        dot.dataset.back = backAttr;
        dot.dataset.hovered = hoveredAttr;
        dot.style.transform = `translate3d(${item.ax.toFixed(1)}px, ${item.ay.toFixed(1)}px, 0)`;
      }

      if (active) {
        const cardY = Math.max(SAFE_TOP, item.ay - 62);
        const cardX = Math.max(96, Math.min(size.width - 96, item.ax));
        const bottomY = cardY + CARD_H;
        if (card) {
          card.dataset.visible = 'true';
          card.dataset.back = 'false';
          card.dataset.hovered = hoveredAttr;
          card.dataset.side = 'center';
          card.dataset.mode = effectiveMode;
          card.style.transform = `translate3d(${cardX.toFixed(1)}px, ${cardY.toFixed(1)}px, 0) translateX(-50%)`;
        }
        if (line) {
          line.dataset.visible = 'true';
          line.dataset.back = 'false';
          line.dataset.active = 'true';
          line.setAttribute(
            'points',
            `${cardX.toFixed(1)},${bottomY.toFixed(1)} ${item.ax.toFixed(1)},${item.ay.toFixed(1)}`,
          );
        }
        if (elbow) {
          elbow.dataset.visible = 'true';
          elbow.dataset.back = 'false';
          elbow.dataset.active = 'true';
          elbow.setAttribute('cx', cardX.toFixed(1));
          elbow.setAttribute('cy', bottomY.toFixed(1));
        }
      } else {
        if (card) card.dataset.visible = 'false';
        if (line) line.dataset.visible = 'false';
        if (elbow) elbow.dataset.visible = 'false';
      }
    }
  });

  return null;
}

function AnnotationPinsOverlay({
  annotations,
  selectedId,
  visible,
  displayMode,
  pinRefs,
  onSelect,
  concealNames = false,
}: {
  annotations: Annotation[];
  selectedId: string;
  visible: boolean;
  displayMode: LabelDisplayMode;
  pinRefs: React.MutableRefObject<PinOverlayRefs>;
  onSelect: (id: string) => void;
  /** Practice questions must not show the answer on the model. */
  concealNames?: boolean;
}) {
  if (!visible || !annotations.length) return null;

  const setHovered = (id: string) => {
    pinRefs.current.hoveredId = id;
  };

  return (
    <div className={`annotation-pins-overlay is-mode-${displayMode}`} aria-label="Model labels">
      {/* Dynamic orthogonal SVG leader lines connecting surface anchor dots to callout cards */}
      <svg className="annotation-leader-svg" aria-hidden="true">
        {annotations.map((item, index) => {
          const color = item.color ?? annotationColors[index % annotationColors.length]!;
          const selected = selectedId === item.id;
          return (
            <g
              key={item.id}
              className={`annotation-leader-group${selected ? ' is-selected' : ''}`}
              style={{ '--annotation-marker-color': color } as React.CSSProperties}
            >
              <polyline
                ref={(node) => {
                  if (node) pinRefs.current.lines.set(item.id, node);
                  else pinRefs.current.lines.delete(item.id);
                }}
                className="annotation-leader-line"
                data-visible="false"
                data-back="false"
                data-active={selected ? 'true' : 'false'}
                fill="none"
              />
              <circle
                ref={(node) => {
                  if (node) pinRefs.current.elbows.set(item.id, node);
                  else pinRefs.current.elbows.delete(item.id);
                }}
                className="annotation-leader-node"
                data-visible="false"
                data-back="false"
                data-active={selected ? 'true' : 'false'}
                r="3"
              />
            </g>
          );
        })}
      </svg>

      {/* Surface anchor dots pinned precisely to each 3D coordinate */}
      {annotations.map((item, index) => {
        const selected = selectedId === item.id;
        const color = item.color ?? annotationColors[index % annotationColors.length]!;
        return (
          <button
            key={`dot-${item.id}`}
            type="button"
            ref={(node) => {
              if (node) pinRefs.current.dots.set(item.id, node);
              else pinRefs.current.dots.delete(item.id);
            }}
            data-visible="false"
            data-back="false"
            data-hovered="false"
            className={`annotation-surface-dot${selected ? ' is-selected' : ''}`}
            style={{ '--annotation-marker-color': color } as React.CSSProperties}
            aria-label={
              concealNames
                ? `Point ${index + 1}`
                : `Focus point ${index + 1}: ${item.label || `Point ${index + 1}`}`
            }
            onPointerEnter={() => setHovered(item.id)}
            onPointerLeave={() => {
              if (pinRefs.current.hoveredId === item.id) setHovered('');
            }}
            onPointerDown={(event) => event.stopPropagation()}
            onClick={(event) => {
              event.stopPropagation();
              onSelect(item.id);
            }}
          >
            <span className="annotation-surface-num">{index + 1}</span>
          </button>
        );
      })}

      {/* Collision-resolved HTML callout cards */}
      {annotations.map((item, index) => {
        const selected = selectedId === item.id;
        const color = item.color ?? annotationColors[index % annotationColors.length]!;
        return (
          <button
            key={`card-${item.id}`}
            type="button"
            ref={(node) => {
              if (node) pinRefs.current.cards.set(item.id, node);
              else pinRefs.current.cards.delete(item.id);
            }}
            data-visible="false"
            data-back="false"
            data-hovered="false"
            data-side="left"
            data-mode={displayMode}
            className={`annotation-callout-card${selected ? ' is-selected' : ''}`}
            style={{ '--annotation-marker-color': color } as React.CSSProperties}
            aria-label={
              concealNames
                ? `Point ${index + 1}`
                : `Annotation ${index + 1}: ${item.label || `Point ${index + 1}`}`
            }
            onPointerEnter={() => setHovered(item.id)}
            onPointerLeave={() => {
              if (pinRefs.current.hoveredId === item.id) setHovered('');
            }}
            onPointerDown={(event) => event.stopPropagation()}
            onClick={(event) => {
              event.stopPropagation();
              onSelect(item.id);
            }}
          >
            <span className="annotation-callout-num">{index + 1}</span>
            <span className="annotation-callout-text">
              {concealNames ? '?' : item.label || `Point ${index + 1}`}
            </span>
          </button>
        );
      })}
    </div>
  );
}

/** Languages a teacher can add without typing a code. */
const LESSON_LANGUAGES = [
  'en',
  'es',
  'fr',
  'de',
  'it',
  'pt',
  'nl',
  'ru',
  'ar',
  'hi',
  'bn',
  'ta',
  'te',
  'mr',
  'gu',
  'kn',
  'ml',
  'pa',
  'ur',
  'zh',
  'ja',
  'ko',
  'id',
  'ms',
  'th',
  'vi',
  'tr',
  'pl',
  'sw',
  'fil',
];

export function AnnotationStudioNative({
  document: initial,
  title,
  mode,
  modelUrl,
  modelFormat,
  onChange,
  onClose,
}: StudioProps) {
  const [document, setDocument] = useState<StudioDocument | null>(initial ?? null);
  const [loaded, setLoaded] = useState<LoadedModel | null>(null);
  const [modelBlob, setModelBlob] = useState<Blob | null>(null);
  const [newModel, setNewModel] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [selectedId, setSelectedId] = useState(initial?.annotations[0]?.id ?? '');
  const [activeTab, setActiveTab] = useState<
    'labels' | 'practice' | 'camera' | 'lighting' | 'animation' | 'assistant'
  >('labels');
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [editingTitle, setEditingTitle] = useState(false);
  const [titleDraft, setTitleDraft] = useState(initial?.scene.title ?? title);
  const [saveStatus, setSaveStatus] = useState<'saved' | 'saving'>('saved');
  const [guideVisible, setGuideVisible] = useState(!initial?.annotations?.length);
  const pinRefs = useRef<PinOverlayRefs>(createPinOverlayRefs());
  const [guideSkipped, setGuideSkipped] = useState<string[]>([]);
  const [lightingSaved, setLightingSaved] = useState(false);
  const [tourViewedModel, setTourViewedModel] = useState(false);
  const [previewMode, setPreviewMode] = useState(false);
  const [previewed, setPreviewed] = useState(false);
  const [downloadedCopy, setDownloadedCopy] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [placing, setPlacing] = useState(false);
  const [placingNew, setPlacingNew] = useState(false);
  const [newPointPinMode] = useState<'mesh' | 'world'>('mesh');
  const [learnerTab, setLearnerTab] = useState<'explore' | 'practice'>('explore');
  const [inspectorSpeaking, setInspectorSpeaking] = useState(false);
  const [activeStep, setActiveStep] = useState(0);
  const [quizQuestion, setQuizQuestion] = useState(0);
  const [quizSelection, setQuizSelection] = useState('');
  const [quizScore, setQuizScore] = useState<{ correct: boolean; answer: string } | null>(null);
  const [quizCorrectCount, setQuizCorrectCount] = useState(0);
  const [quizFinished, setQuizFinished] = useState(false);
  const [clipIndex, setClipIndex] = useState(
    initial?.scene.autoplay_animation
      ? Math.max(0, initial.scene.default_animation_index ?? 0)
      : (initial?.scene.default_animation_index ?? -1),
  );
  const [playbackSpeed, setPlaybackSpeed] = useState(1);
  const [animationTime, setAnimationTime] = useState(0);
  const [seekRequest, setSeekRequest] = useState<{ time: number; seq: number } | null>(null);
  const seekSeqRef = useRef(0);
  const [toastMsg, setToastMsg] = useState('');
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [creditError, setCreditError] = useState('');
  const [cameraResetTick, setCameraResetTick] = useState(0);
  const [azDraft, setAzDraft] = useState(
    String(Math.round(initial?.scene.default_view_azimuth_deg ?? 0)),
  );
  const [elDraft, setElDraft] = useState(
    String(Math.round(90 - (initial?.scene.default_view_polar_deg ?? 68))),
  );
  const cameraInitializedFor = useRef<string | null>(null);
  const [animationLoop, setAnimationLoop] = useState(true);
  const [animationNames, setAnimationNames] = useState<Record<string, string>>(
    initial?.scene.animation_names ?? {},
  );
  const [animationRename, setAnimationRename] = useState<number | null>(null);
  const [annotationVisibility, setAnnotationVisibility] = useState(true);
  const [labelDisplayMode, setLabelDisplayMode] = useState<LabelDisplayMode>('callouts');
  const [autoRotate] = useState((initial?.scene.idle_rotate_seconds ?? 0) > 0);
  const [readAloud, setReadAloud] = useState(false);
  const [speechAvailable, setSpeechAvailable] = useState(false);
  const [selectedLanguage, setSelectedLanguage] = useState(initial?.scene.default_language ?? 'en');
  const [creditDraft, setCreditDraft] = useState<CreditDraft>(
    initial?.scene.model_attribution ?? {
      modelName: '',
      authorName: '',
      authorUrl: '',
      licenseLabel: '',
      licenseUrl: null,
      sourceUrl: '',
    },
  );
  const [learnerPlaying, setLearnerPlaying] = useState(initial?.scene.autoplay_animation ?? false);
  const [undoState, setUndoState] = useState(0);
  const [redoState, setRedoState] = useState(0);
  const history = useRef<StudioDocument[]>([]);
  const redo = useRef<StudioDocument[]>([]);
  const fileRef = useRef<HTMLInputElement>(null);
  const sourceInput = useRef<HTMLInputElement>(null);
  const packageInput = useRef<HTMLInputElement>(null);
  const orbitRef = useRef<React.ComponentRef<typeof OrbitControls> | null>(null);
  const studioRef = useRef<HTMLDivElement>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const renderSceneRef = useRef<THREE.Scene | null>(null);
  const renderCameraRef = useRef<THREE.Camera | null>(null);
  const callback = useRef(onChange);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingChange = useRef<{ document: StudioDocument; model: Blob; newModel: boolean } | null>(
    null,
  );
  callback.current = onChange;
  useEffect(
    () => () => {
      if (saveTimer.current) clearTimeout(saveTimer.current);
      const pending = pendingChange.current;
      if (pending) callback.current?.(pending.document, pending.model, pending.newModel);
    },
    [],
  );
  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => {
      if (!pendingChange.current) return;
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, []);
  useEffect(() => {
    const onFullscreen = () =>
      setIsFullscreen(window.document.fullscreenElement === studioRef.current);
    window.addEventListener('fullscreenchange', onFullscreen);
    return () => window.removeEventListener('fullscreenchange', onFullscreen);
  }, []);

  const notify = useCallback((message: string) => {
    setToastMsg(message);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToastMsg(''), 2200);
  }, []);
  const requestSeek = useCallback((time: number) => {
    const safe = Math.max(0, Number.isFinite(time) ? time : 0);
    setAnimationTime(safe);
    seekSeqRef.current += 1;
    setSeekRequest({ time: safe, seq: seekSeqRef.current });
  }, []);
  useEffect(() => {
    if (!document || !orbitRef.current || !loaded) return;
    const { default_view_azimuth_deg: azimuth, default_view_polar_deg: polar } = document.scene;
    if (azimuth == null || polar == null) return;
    if (cameraInitializedFor.current === document.id) return;
    cameraInitializedFor.current = document.id;
    const controls = orbitRef.current;
    const offset = controls.object.position.clone().sub(controls.target);
    const distance = Math.max(offset.length(), 1);
    const spherical = new THREE.Spherical(
      distance,
      THREE.MathUtils.degToRad(polar),
      THREE.MathUtils.degToRad(azimuth),
    );
    controls.object.position
      .copy(controls.target)
      .add(new THREE.Vector3().setFromSpherical(spherical));
    controls.update();
  }, [
    document?.id,
    document?.scene.default_view_azimuth_deg,
    document?.scene.default_view_polar_deg,
    loaded,
  ]);
  useEffect(() => {
    setAzDraft(String(Math.round(document?.scene.default_view_azimuth_deg ?? 0)));
    setElDraft(String(Math.round(90 - (document?.scene.default_view_polar_deg ?? 68))));
  }, [document?.scene.default_view_azimuth_deg, document?.scene.default_view_polar_deg]);

  useEffect(() => {
    if (!loaded?.animations.length || !document?.scene.autoplay_animation) return;
    const requested = document.scene.default_animation_index ?? -1;
    setClipIndex(requested >= 0 ? requested : 0);
  }, [
    document?.id,
    document?.scene.autoplay_animation,
    document?.scene.default_animation_index,
    loaded,
  ]);

  const selected = document?.annotations.find((item) => item.id === selectedId) ?? null;
  const translation = selected
    ? document?.translations.find(
        (item) => item.annotation_id === selected.id && item.language_code === selectedLanguage,
      )
    : undefined;
  const annotations = document?.annotations ?? [];
  const ordered = useMemo(
    () => [...annotations].sort((a, b) => a.order_index - b.order_index),
    [annotations],
  );

  const write = useCallback(
    (next: StudioDocument, save = true) => {
      const updated = {
        ...next,
        updatedAt: new Date().toISOString(),
        scene: { ...next.scene, updated_at: new Date().toISOString() },
      };
      setDocument(updated);
      if (save && modelBlob && mode === 'edit') {
        setSaveStatus('saving');
        pendingChange.current = { document: updated, model: modelBlob, newModel };
        if (saveTimer.current) clearTimeout(saveTimer.current);
        saveTimer.current = setTimeout(() => {
          const pending = pendingChange.current;
          pendingChange.current = null;
          saveTimer.current = null;
          if (pending) callback.current?.(pending.document, pending.model, pending.newModel);
          setSaveStatus('saved');
        }, 300);
      }
    },
    [modelBlob, mode, newModel],
  );

  const commit = useCallback(
    (next: StudioDocument) => {
      if (!document) return;
      history.current = [...history.current.slice(-39), document];
      redo.current = [];
      setUndoState(history.current.length);
      setRedoState(0);
      write(next);
    },
    [document, write],
  );

  const load = useCallback(
    async (blob: Blob, format: string, basePath = '', resources: ModelResources = new Map()) => {
      setLoading(true);
      setError('');
      try {
        if (blob.size > 50 * 1024 * 1024) throw new Error('Models must be 50 MB or smaller.');
        const parsed = await parseModel(await blob.arrayBuffer(), format, basePath, resources);
        const normalizedFormat = format.toLowerCase().replace(/^\./, '');
        let savedBlob = blob;
        if (normalizedFormat !== 'glb')
          savedBlob = await exportGlb(parsed.scene, parsed.animations);
        setLoaded(parsed);
        setModelBlob(savedBlob);
        setClipIndex(-1);
        return { ...parsed, blob: savedBlob };
      } catch (cause) {
        setError((cause as Error).message || 'The model could not be opened.');
        return null;
      } finally {
        setLoading(false);
      }
    },
    [],
  );

  useEffect(() => {
    if (!loaded) return;
    return () => {
      const urls = (loaded.scene.userData.annotationStudioAssetUrls ?? []) as string[];
      urls.forEach((url) => URL.revokeObjectURL(url));
    };
  }, [loaded]);

  useEffect(() => {
    if (!modelUrl) return;
    const controller = new AbortController();
    void (async () => {
      setLoading(true);
      setError('');
      try {
        const response = await fetch(modelUrl, {
          credentials: 'include',
          signal: controller.signal,
        });
        if (!response.ok)
          throw new Error('The model could not be opened. Check access and try again.');
        const blob = await response.blob();
        const absoluteModelUrl = new URL(modelUrl, window.location.href);
        const parsed = await load(blob, modelFormat, new URL('.', absoluteModelUrl).href);
        if (!parsed || controller.signal.aborted) return;
        if (!initial) {
          setDocument(initialDocument(title, null, parsed.animations));
        } else if (!initial.scene.animations?.length && parsed.animations.length) {
          setDocument({
            ...initial,
            scene: {
              ...initial.scene,
              animations: parsed.animations.map((clip, index) => ({
                name: clip.name || `Animation ${index + 1}`,
                duration: clip.duration,
                index,
              })),
            },
          });
        }
      } catch (cause) {
        if (!controller.signal.aborted)
          setError((cause as Error).message || 'The model could not be opened.');
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    })();
    return () => controller.abort();
  }, [initial, load, modelFormat, modelUrl, title]);

  async function importFile(selection?: FileList | File[] | File | null) {
    const files = selection instanceof File ? [selection] : selection ? Array.from(selection) : [];
    if (!files.length) return;
    let packageFiles = new Map<string, Blob>(files.map((file) => [file.name, file]));
    let attribution: StudioDocument['scene']['model_attribution'] = null;
    let importedDocument: StudioDocument | null = null;
    const archive = files.find((file) => /\.(zip|3dexperience)$/i.test(file.name));
    if (archive) {
      try {
        if (archive.size > 50 * 1024 * 1024)
          throw new Error('Model packages must be 50 MB or smaller.');
        const entries = unzipSync(new Uint8Array(await archive.arrayBuffer()));
        const unpacked = Object.entries(entries).filter(
          ([path, data]) =>
            !path.endsWith('/') && !path.includes('__MACOSX/') && data.byteLength > 0,
        );
        if (unpacked.reduce((size, [, data]) => size + data.byteLength, 0) > 150 * 1024 * 1024)
          throw new Error('This package expands beyond the 150 MB safety limit.');
        if (archive.name.toLowerCase().endsWith('.3dexperience')) {
          const manifestBytes = entries['manifest.json'];
          const manifest =
            manifestBytes &&
            (JSON.parse(new TextDecoder().decode(manifestBytes)) as {
              format?: string;
              formatVersion?: number;
              experienceId?: string;
              languages?: string[];
              files?: { path: string; bytes: number; sha256: string }[];
            });
          if (
            !manifest ||
            manifest.format !== '3dexperience' ||
            manifest.formatVersion !== 1 ||
            !Array.isArray(manifest.files)
          )
            throw new Error('This .3dexperience file has an unsupported or incomplete manifest.');
          const seen = new Set<string>();
          for (const record of manifest.files) {
            const path = record.path.replaceAll('\\', '/');
            if (
              !path ||
              path.startsWith('/') ||
              path.split('/').includes('..') ||
              seen.has(path.toLowerCase())
            )
              throw new Error('The lesson file contains an invalid or duplicate asset path.');
            seen.add(path.toLowerCase());
            const bytes = entries[path];
            if (
              !bytes ||
              bytes.byteLength !== record.bytes ||
              (await sha256Bytes(bytes)) !== record.sha256
            )
              throw new Error(`The lesson file asset “${path}” failed its integrity check.`);
          }
          if (seen.size !== unpacked.length - 1)
            throw new Error('The lesson file contains unlisted or missing assets.');
        }
        packageFiles = new Map(unpacked.map(([path, data]) => [path, new Blob([data])]));
        const manifestBlob = packageFiles.get('manifest.json');
        if (manifestBlob) {
          const experienceBlob = packageFiles.get('experience.json');
          if (!experienceBlob) throw new Error('This lesson file is missing its lesson data.');
          const raw = JSON.parse(await experienceBlob.text()) as Record<string, unknown>;
          const scene = raw.scene as StudioDocument['scene'];
          const language = scene?.default_language ?? 'en';
          const translationBlobs = [...packageFiles.entries()].filter(([path]) =>
            /^translations\/[a-z]{2,3}(?:-[A-Za-z]{2,4})?\.json$/i.test(path),
          );
          const translations = (
            await Promise.all(
              translationBlobs.map(
                async ([, blob]) => JSON.parse(await blob.text()) as StudioDocument['translations'],
              ),
            )
          ).flat();
          const questions = (raw.quizQuestions ?? []) as StudioDocument['quizQuestions'];
          let thumbnail: StudioDocument['thumbnail'] = null;
          const thumbnailBlob = scene?.thumbnail_url
            ? packageFiles.get(scene.thumbnail_url)
            : undefined;
          if (thumbnailBlob?.type === 'image/jpeg' && thumbnailBlob.size <= 600_000) {
            const bytes = new Uint8Array(await thumbnailBlob.arrayBuffer());
            let binary = '';
            for (let i = 0; i < bytes.length; i += 0x8000)
              binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
            thumbnail = `data:image/jpeg;base64,${btoa(binary)}`;
          }
          importedDocument = annotationStudioDocumentSchema.parse({
            ...raw,
            scene: { ...scene, thumbnail_url: null },
            id: scene.id,
            translations,
            quiz:
              (raw.quiz as StudioDocument['quiz']) ??
              (questions.length
                ? {
                    id: questions[0]!.quiz_id,
                    scene_id: scene.id,
                    title: 'Check your understanding',
                    created_at: scene.created_at,
                    updated_at: scene.updated_at,
                  }
                : null),
            quizQuestions: questions,
            thumbnail,
            updatedAt: scene.updated_at,
          });
          const manifest = JSON.parse(await manifestBlob.text()) as { languages?: string[] };
          void language;
          if (manifest.languages?.length && translations.length === 0)
            throw new Error('This lesson file has no supported translation data.');
        } else {
          for (const [path, blob] of packageFiles) {
            if (!/license.*\.txt$|readme.*\.txt$/i.test(path.split(/[\\/]/).at(-1) ?? '')) continue;
            const text = await blob.text();
            const field = (name: string) =>
              text.match(new RegExp(`\\*\\s*${name}:\\s*(.+)`, 'i'))?.[1]?.trim();
            const source = field('source')?.match(/https?:\/\/\S+/)?.[0];
            const author = field('author');
            const titleText = field('title');
            const license = field('license type');
            const authorMatch = author?.match(/^(.*?)\s*\((https?:\/\/[^)]+)\)/);
            const licenseMatch = license?.match(/^(.*?)\s*\((https?:\/\/[^)]+)\)/);
            const authorUrl = authorMatch?.[2] ?? source;
            if (source && authorUrl && (titleText || author)) {
              attribution = {
                modelName: titleText ?? archive.name.replace(/\.zip$/i, ''),
                authorName: authorMatch?.[1]?.trim() ?? author ?? 'Unknown',
                authorUrl,
                licenseLabel: licenseMatch?.[1]?.trim() ?? license ?? 'See source',
                licenseUrl: licenseMatch?.[2] ?? null,
                sourceUrl: source,
              };
            }
          }
        }
      } catch (cause) {
        setError((cause as Error).message || 'This model package could not be opened.');
        return;
      }
    }
    const priority: Record<string, number> = {
      glb: 0,
      gltf: 1,
      fbx: 2,
      obj: 3,
      ply: 4,
      stl: 5,
      dae: 6,
      '3mf': 7,
    };
    const extension = (name: string) => name.split('.').at(-1)?.toLowerCase() ?? '';
    const candidates = [...packageFiles.keys()]
      .filter((name) => extension(name) in priority)
      .sort(
        (a, b) =>
          (priority[extension(a)] ?? 99) - (priority[extension(b)] ?? 99) || a.length - b.length,
      );
    const modelPath = importedDocument?.scene.model_url ?? candidates[0];
    if (!modelPath || !packageFiles.has(modelPath)) {
      setError(
        'No supported 3D model was found. Choose GLB, GLTF, OBJ, FBX, STL, PLY, DAE, 3MF, a Sketchfab ZIP or a .3dexperience lesson file.',
      );
      return;
    }
    const modelFile = packageFiles.get(modelPath)!;
    const ext = modelPath.split('.').at(-1)?.toLowerCase() ?? '';
    const resources = new Map([...packageFiles].filter(([path]) => path !== modelPath));
    const parsed = await load(modelFile, ext, '', resources);
    if (!parsed) return;
    let next =
      importedDocument ??
      initialDocument(
        attribution?.modelName ??
          modelPath
            .split(/[\\/]/)
            .at(-1)!
            .replace(/\.[^.]+$/, '')
            .replace(/[-_]+/g, ' '),
        modelPath.split(/[\\/]/).at(-1)!,
        parsed.animations,
      );
    next = {
      ...next,
      scene: {
        ...next.scene,
        model_url: 'models/model.glb',
        model_format: 'glb',
        ...(attribution
          ? { model_source: 'sketchfab' as const, model_attribution: attribution }
          : {}),
      },
    };
    setDocument(next);
    setCreditDraft(
      attribution ??
        next.scene.model_attribution ?? {
          modelName: '',
          authorName: '',
          authorUrl: '',
          licenseLabel: '',
          licenseUrl: null,
          sourceUrl: '',
        },
    );
    setNewModel(true);
    setSelectedId(next.annotations[0]?.id ?? '');
    callback.current?.(next, parsed.blob, true);
  }

  async function downloadLessonFile() {
    if (!document || !modelBlob) return;
    try {
      const language = document.scene.default_language || 'en';
      const languages = [
        ...new Set([language, ...document.translations.map((item) => item.language_code)]),
      ];
      const translations = Object.fromEntries(
        languages.map((code) => [
          code,
          document.translations.filter((item) => item.language_code === code),
        ]),
      );
      const scene = {
        ...document.scene,
        model_url: 'models/model.glb',
        model_format: 'glb' as const,
        thumbnail_url: document.thumbnail ? 'images/thumbnail.jpg' : null,
        owner_id: null,
        org_id: null,
        is_published: false as const,
        publish_slug: null,
        ar_usdz_url: null,
        approval_status: 'draft' as const,
        approval_requested_at: null,
        approval_decided_at: null,
        approval_decided_by: null,
        approval_note: null,
      };
      const experience = {
        scene,
        annotations: document.annotations.map((item) => ({
          ...item,
          label: item.label || 'Teaching point',
          mesh_uuid: item.mesh_uuid ?? null,
          mesh_path: item.mesh_path ?? null,
          pin_mode: item.pin_mode ?? 'world',
          trigger_animation_index: item.trigger_animation_index ?? -1,
          loop_animation: item.loop_animation ?? false,
          visual_effect: item.visual_effect ?? 'none',
        })),
        quizQuestions: document.quizQuestions.map((item) => ({
          ...item,
          source: 'manual' as const,
        })),
        creator: null,
        org: null,
      };
      const translationFiles = Object.fromEntries(
        languages.map((code) => [
          `translations/${code}.json`,
          strToU8(JSON.stringify(translations[code])),
        ]),
      );
      const packageEntries: Record<string, Uint8Array> = {
        'experience.json': strToU8(JSON.stringify(experience)),
        'audio/index.json': strToU8('[]'),
        'attribution.json': strToU8(JSON.stringify(document.scene.model_attribution ?? null)),
        'models/model.glb': new Uint8Array(await modelBlob.arrayBuffer()),
        ...translationFiles,
      };
      if (document.thumbnail) {
        const base64 = document.thumbnail.split(',')[1] ?? '';
        const binary = atob(base64);
        packageEntries['images/thumbnail.jpg'] = Uint8Array.from(binary, (char) =>
          char.charCodeAt(0),
        );
      }
      const revision = await sha256(JSON.stringify({ experience, translations }));
      const files = await Promise.all(
        Object.entries(packageEntries).map(async ([path, bytes]) => ({
          path,
          bytes: bytes.byteLength,
          sha256: await sha256Bytes(bytes),
        })),
      );
      packageEntries['manifest.json'] = strToU8(
        JSON.stringify({
          format: '3dexperience',
          formatVersion: 1,
          minimumPlayerVersion: '1.0.0',
          experienceId: document.id,
          exportId: newId(),
          revision,
          exportedAt: new Date().toISOString(),
          languages,
          audio: 'none',
          textOnlyLanguages: languages,
          files,
        }),
      );
      const archive = zipSync(packageEntries, { level: 6 });
      saveFile(
        new Blob([archive], { type: 'application/zip' }),
        `${
          document.scene.title
            .replace(/[^\w -]+/g, '')
            .trim()
            .replace(/\s+/g, '-') || '3d-lesson'
        }.3dexperience`,
      );
      setDownloadedCopy(true);
      setError('');
      notify('Lesson file exported');
    } catch (cause) {
      setError((cause as Error).message || 'Could not create the lesson file.');
    }
  }

  async function importLessonFile(file?: File) {
    if (!file) return;
    await importFile(file);
  }

  async function startPracticeModel(model: (typeof practiceModels)[number]) {
    setError('');
    try {
      const { scene, animations } = model.create();
      const blob = await exportGlb(scene, animations);
      const parsed = await load(blob, 'glb');
      if (!parsed) return;
      setNewModel(true);
      const next = initialDocument(model.title, `${model.id}.glb`, parsed.animations);
      setDocument({
        ...next,
        scene: { ...next.scene, category: model.subject, description: model.note },
      });
    } catch (cause) {
      setError((cause as Error).message || 'Could not prepare this practice model.');
    }
  }

  function undo() {
    if (!document || !history.current.length) return;
    redo.current = [...redo.current, document];
    const previous = history.current.at(-1)!;
    history.current = history.current.slice(0, -1);
    setUndoState(history.current.length);
    setRedoState(redo.current.length);
    write(previous);
  }

  function redoChange() {
    if (!document || !redo.current.length) return;
    history.current = [...history.current, document];
    const next = redo.current.at(-1)!;
    redo.current = redo.current.slice(0, -1);
    setUndoState(history.current.length);
    setRedoState(redo.current.length);
    write(next);
  }

  function updateAnnotation(
    id: string,
    change: Partial<Annotation>,
    titleText?: string,
    bodyText?: string,
    askText?: string,
  ) {
    if (!document) return;
    const now = new Date().toISOString();
    const translations = [...document.translations];
    if (titleText !== undefined || bodyText !== undefined || askText !== undefined) {
      const index = translations.findIndex(
        (item) => item.annotation_id === id && item.language_code === selectedLanguage,
      );
      if (index < 0)
        translations.push({
          id: newId(),
          annotation_id: id,
          language_code: selectedLanguage,
          title: titleText ?? '',
          body: bodyText ?? '',
          ...(askText ? { ask: askText } : {}),
          created_at: now,
          updated_at: now,
        });
      else
        translations[index] = {
          ...translations[index]!,
          ...(titleText !== undefined ? { title: titleText } : {}),
          ...(bodyText !== undefined ? { body: bodyText } : {}),
          ...(askText !== undefined ? { ask: askText } : {}),
          updated_at: now,
        };
    }
    commit({
      ...document,
      annotations: document.annotations.map((item) =>
        item.id === id ? { ...item, ...change } : item,
      ),
      translations,
    });
  }

  function addPoint(hit: SurfaceHit) {
    if (!document) return;
    if (placing && !placingNew && selected) {
      const worldPin = selected.pin_mode === 'world';
      updateAnnotation(selected.id, {
        position: { x: hit.position.x, y: hit.position.y, z: hit.position.z },
        mesh_local_position: worldPin
          ? null
          : { x: hit.localPosition.x, y: hit.localPosition.y, z: hit.localPosition.z },
        normal: { x: hit.normal.x, y: hit.normal.y, z: hit.normal.z },
        mesh_uuid: null,
        mesh_path: worldPin ? null : hit.path,
        pin_mode: worldPin ? 'world' : 'mesh',
      });
      cancelPlacement();
      return;
    }
    if (!placing || mode !== 'edit') return;
    const now = new Date().toISOString();
    const annotationId = newId();
    const annotation = {
      id: annotationId,
      scene_id: document.id,
      label: `Point ${document.annotations.length + 1}`,
      position: { x: hit.position.x, y: hit.position.y, z: hit.position.z },
      mesh_local_position:
        newPointPinMode === 'world'
          ? null
          : { x: hit.localPosition.x, y: hit.localPosition.y, z: hit.localPosition.z },
      normal: { x: hit.normal.x, y: hit.normal.y, z: hit.normal.z },
      order_index: document.annotations.length,
      created_at: now,
      mesh_uuid: null,
      mesh_path: newPointPinMode === 'world' ? null : hit.path,
      pin_mode: newPointPinMode,
      color: annotationColors[document.annotations.length % annotationColors.length],
      trigger_animation_index: -1,
      loop_animation: false,
      visual_effect: 'none' as const,
    };
    const translation = {
      id: newId(),
      annotation_id: annotationId,
      language_code: document.scene.default_language,
      title: 'New teaching point',
      body: 'Explain what learners should notice here.',
      created_at: now,
      updated_at: now,
    };
    commit({
      ...document,
      annotations: [...document.annotations, annotation],
      translations: [...document.translations, translation],
    });
    setSelectedId(annotationId);
    cancelPlacement();
    notify('Label placed');
  }

  function reorder(id: string, direction: -1 | 1) {
    const index = ordered.findIndex((item) => item.id === id);
    const target = index + direction;
    if (!document || target < 0 || target >= ordered.length) return;
    const items = [...ordered];
    [items[index], items[target]] = [items[target]!, items[index]!];
    commit({
      ...document,
      annotations: items.map((item, order_index) => ({ ...item, order_index })),
    });
  }

  function removeAnnotation(id: string) {
    if (!document) return;
    const remaining = ordered
      .filter((item) => item.id !== id)
      .map((item, order_index) => ({ ...item, order_index }));
    const quizQuestions = document.quizQuestions
      .filter((question) => question.annotation_id !== id)
      .map((question) => ({
        ...question,
        distractor_ids: question.distractor_ids.filter((value) => value !== id),
      }));
    commit({
      ...document,
      annotations: remaining,
      translations: document.translations.filter((item) => item.annotation_id !== id),
      quizQuestions,
      quiz: quizQuestions.length ? document.quiz : null,
    });
    if (selectedId === id) setSelectedId(remaining[0]?.id ?? '');
    notify('Label deleted');
  }

  function duplicateAnnotation(id: string) {
    if (!document) return;
    const source = document.annotations.find((item) => item.id === id);
    if (!source) return;
    const now = new Date().toISOString();
    const copyId = newId();
    const copy = {
      ...source,
      id: copyId,
      label: `${source.label} copy`,
      order_index: ordered.length,
      created_at: now,
    };
    const translations = document.translations
      .filter((item) => item.annotation_id === id)
      .map((item) => ({
        ...item,
        id: newId(),
        annotation_id: copyId,
        created_at: now,
        updated_at: now,
      }));
    commit({
      ...document,
      annotations: [...document.annotations, copy],
      translations: [...document.translations, ...translations],
    });
    setSelectedId(copyId);
    notify('Label duplicated');
  }

  const assistantParts = useMemo(() => (loaded ? partCatalogue(loaded.scene) : []), [loaded]);

  function translationFor(id: string, language: string) {
    return document?.translations.find(
      (item) => item.annotation_id === id && item.language_code === language,
    );
  }

  function assistantContext(): StudioAssistantRequest['studio'] {
    const doc = document!;
    const language = doc.scene.default_language;
    return {
      title: doc.scene.title,
      description: doc.scene.description ?? null,
      language,
      languages: doc.scene.supported_languages,
      selectedId: selectedId || null,
      annotations: ordered.map((item, index) => {
        const text = translationFor(item.id, language);
        return {
          id: item.id,
          order: index,
          title: (text?.title || item.label || `Label ${index + 1}`).slice(0, 500),
          body: (text?.body ?? '').slice(0, 4000),
          part: item.mesh_path?.length ? item.mesh_path.join('/').slice(0, 1000) : null,
        };
      }),
      parts: assistantParts,
      animations: (doc.scene.animations ?? []).map((clip) => ({
        index: clip.index,
        name: (doc.scene.animation_names?.[String(clip.index)] || clip.name).slice(0, 300),
      })),
      quizQuestions: doc.quizQuestions.length,
    };
  }

  /** Applies a batch of accepted proposals as one history entry, so one Undo reverts it. */
  function applyAssistantActions(
    actions: readonly StudioAssistantAction[],
  ): StudioAssistantApplyResult {
    if (!document || !loaded) return { applied: 0, skipped: ['the model is not loaded'] };
    const now = new Date().toISOString();
    const language = document.scene.default_language;
    let next: StudioDocument = {
      ...document,
      annotations: [...ordered],
      translations: [...document.translations],
      quizQuestions: [...document.quizQuestions],
    };
    const skipped: string[] = [];
    let applied = 0;
    let firstNew = '';

    const setText = (id: string, lang: string, title?: string, body?: string, ask?: string) => {
      const index = next.translations.findIndex(
        (item) => item.annotation_id === id && item.language_code === lang,
      );
      if (index < 0)
        next.translations.push({
          id: newId(),
          annotation_id: id,
          language_code: lang,
          title: title ?? '',
          body: body ?? '',
          ...(ask ? { ask } : {}),
          created_at: now,
          updated_at: now,
        });
      else
        next.translations[index] = {
          ...next.translations[index]!,
          ...(title !== undefined ? { title } : {}),
          ...(body !== undefined ? { body } : {}),
          ...(ask !== undefined ? { ask } : {}),
          updated_at: now,
        };
    };

    for (const action of actions) {
      switch (action.type) {
        case 'add_label': {
          if (next.annotations.length >= 100) {
            skipped.push(`“${action.title}” (100-label limit)`);
            break;
          }
          const hit = surfacePointForPart(loaded.scene, action.part);
          if (!hit) {
            skipped.push(`“${action.title}” (part not found on the model)`);
            break;
          }
          const id = newId();
          const index = next.annotations.length;
          next.annotations.push({
            id,
            scene_id: next.id,
            label: action.title,
            position: { x: hit.position.x, y: hit.position.y, z: hit.position.z },
            mesh_local_position: {
              x: hit.localPosition.x,
              y: hit.localPosition.y,
              z: hit.localPosition.z,
            },
            normal: { x: hit.normal.x, y: hit.normal.y, z: hit.normal.z },
            order_index: index,
            created_at: now,
            mesh_uuid: null,
            mesh_path: hit.path,
            pin_mode: 'mesh',
            color: annotationColors[index % annotationColors.length],
            trigger_animation_index: -1,
            loop_animation: false,
            visual_effect: 'none',
          });
          setText(id, language, action.title, action.body, action.ask);
          firstNew ||= id;
          applied += 1;
          break;
        }
        case 'edit_label': {
          const index = next.annotations.findIndex((item) => item.id === action.id);
          if (index < 0) {
            skipped.push('an edit to a label that no longer exists');
            break;
          }
          if (action.title)
            next.annotations[index] = { ...next.annotations[index]!, label: action.title };
          setText(action.id, language, action.title, action.body, action.ask);
          applied += 1;
          break;
        }
        case 'remove_label': {
          if (!next.annotations.some((item) => item.id === action.id)) break;
          next.annotations = next.annotations.filter((item) => item.id !== action.id);
          next.translations = next.translations.filter((item) => item.annotation_id !== action.id);
          next.quizQuestions = next.quizQuestions
            .filter((question) => question.annotation_id !== action.id)
            .map((question) => ({
              ...question,
              distractor_ids: question.distractor_ids.filter((value) => value !== action.id),
            }));
          applied += 1;
          break;
        }
        case 'reorder_labels': {
          const rank = new Map(action.ids.map((id, index) => [id, index]));
          next.annotations = [...next.annotations].sort(
            (a, b) =>
              (rank.get(a.id) ?? 1000 + a.order_index) - (rank.get(b.id) ?? 1000 + b.order_index),
          );
          applied += 1;
          break;
        }
        case 'set_details': {
          next = {
            ...next,
            scene: {
              ...next.scene,
              ...(action.title ? { title: action.title } : {}),
              ...(action.description !== undefined
                ? { description: action.description || null }
                : {}),
            },
          };
          if (action.title) setTitleDraft(action.title);
          applied += 1;
          break;
        }
        case 'translate': {
          const known = new Set(next.annotations.map((item) => item.id));
          if (!next.scene.supported_languages.includes(action.language))
            next = {
              ...next,
              scene: {
                ...next.scene,
                supported_languages: [...next.scene.supported_languages, action.language],
              },
            };
          for (const item of action.items)
            if (known.has(item.id))
              setText(item.id, action.language, item.title, item.body, item.ask);
          applied += 1;
          break;
        }
        case 'build_quiz': {
          const ids = action.ids.filter((id) => next.annotations.some((item) => item.id === id));
          if (ids.length < 2) {
            skipped.push('the quiz (needs at least two labels)');
            break;
          }
          const quiz = next.quiz ?? {
            id: newId(),
            scene_id: next.id,
            title: 'Check your understanding',
            created_at: now,
            updated_at: now,
          };
          const existing = new Set(next.quizQuestions.map((question) => question.annotation_id));
          const pool = next.annotations.map((item) => item.id);
          for (const id of ids) {
            if (existing.has(id)) continue;
            next.quizQuestions.push({
              id: newId(),
              quiz_id: quiz.id,
              annotation_id: id,
              question_type: 'identify',
              distractor_ids: pool
                .filter((other) => other !== id)
                .sort(() => Math.random() - 0.5)
                .slice(0, 3),
              order_index: next.quizQuestions.length,
              source: 'ai',
              created_at: now,
            });
          }
          next = { ...next, quiz };
          applied += 1;
          break;
        }
      }
    }
    next = {
      ...next,
      annotations: next.annotations.map((item, order_index) => ({ ...item, order_index })),
      quizQuestions: next.quizQuestions.map((item, order_index) => ({ ...item, order_index })),
      quiz: next.quizQuestions.length || next.quiz ? next.quiz : null,
    };
    const parsed = annotationStudioDocumentSchema.safeParse(next);
    if (!parsed.success) return { applied: 0, skipped: ['the batch (it did not pass validation)'] };
    if (applied) {
      commit(next);
      if (firstNew) setSelectedId(firstNew);
      notify(`Applied ${applied} AI change${applied === 1 ? '' : 's'}`);
    }
    return { applied, skipped };
  }

  function toggleQuestion(id: string, checked: boolean) {
    if (!document) return;
    const now = new Date().toISOString();
    const quiz = document.quiz ?? {
      id: newId(),
      scene_id: document.id,
      title: 'Check your understanding',
      created_at: now,
      updated_at: now,
    };
    const existing = document.quizQuestions.find((question) => question.annotation_id === id);
    const distractor_ids = document.annotations
      .filter((item) => item.id !== id)
      .slice(0, 10)
      .map((item) => item.id);
    const question = {
      id: existing?.id ?? newId(),
      quiz_id: quiz.id,
      annotation_id: id,
      question_type: existing?.question_type ?? ('identify' as const),
      distractor_ids,
      order_index: document.quizQuestions.length,
      source: 'manual' as const,
      created_at: existing?.created_at ?? now,
    };
    const quizQuestions = checked
      ? existing
        ? document.quizQuestions
        : [...document.quizQuestions, question]
      : document.quizQuestions
          .filter((item) => item.annotation_id !== id)
          .map((item, order_index) => ({ ...item, order_index }));
    commit({ ...document, quiz: quizQuestions.length ? quiz : null, quizQuestions });
  }

  function updateQuizType(id: string, question_type: 'identify' | 'locate') {
    if (!document) return;
    commit({
      ...document,
      quizQuestions: document.quizQuestions.map((question) =>
        question.annotation_id === id ? { ...question, question_type } : question,
      ),
    });
  }

  function reorderQuiz(id: string, direction: -1 | 1) {
    if (!document) return;
    const index = document.quizQuestions.findIndex((question) => question.id === id);
    const target = index + direction;
    if (index < 0 || target < 0 || target >= document.quizQuestions.length) return;
    const questions = [...document.quizQuestions];
    [questions[index], questions[target]] = [questions[target]!, questions[index]!];
    commit({
      ...document,
      quizQuestions: questions.map((question, order_index) => ({ ...question, order_index })),
    });
  }

  function shuffleQuizDistractors() {
    if (!document) return;
    const shuffled = document.quizQuestions.map((question) => ({
      ...question,
      distractor_ids: [...question.distractor_ids].sort(() => Math.random() - 0.5),
    }));
    commit({ ...document, quizQuestions: shuffled });
  }

  function createQuiz() {
    if (!document) return;
    const now = new Date().toISOString();
    commit({
      ...document,
      quiz: {
        id: newId(),
        scene_id: document.id,
        title: 'Check your understanding',
        created_at: now,
        updated_at: now,
      },
    });
  }

  function addLanguage(code: string) {
    if (!document || !/^[a-z]{2,3}(?:-[A-Za-z]{2,4})?$/.test(code)) return;
    const supported_languages = [...new Set([...document.scene.supported_languages, code])];
    commit({ ...document, scene: { ...document.scene, supported_languages } });
    setSelectedLanguage(code);
  }

  function updateCredit(field: keyof CreditDraft, value: string) {
    const next = { ...creditDraft, [field]: value || (field === 'licenseUrl' ? null : '') };
    if (field === 'sourceUrl' && !creditDraft.authorUrl) next.authorUrl = value;
    setCreditDraft(next as CreditDraft);
    const validWeb = (url: string) => {
      try {
        return new URL(url).protocol === 'https:';
      } catch {
        return false;
      }
    };
    if (
      document &&
      next.modelName.trim() &&
      next.authorName.trim() &&
      next.licenseLabel.trim() &&
      validWeb(next.authorUrl) &&
      validWeb(next.sourceUrl) &&
      (!next.licenseUrl || validWeb(next.licenseUrl))
    ) {
      commit({ ...document, scene: { ...document.scene, model_attribution: next as CreditDraft } });
    }
  }

  function saveOpeningView() {
    if (!document || !orbitRef.current) return;
    const offset = orbitRef.current.object.position.clone().sub(orbitRef.current.target);
    const length = Math.max(offset.length(), 0.0001);
    const azimuth = Math.round(THREE.MathUtils.radToDeg(Math.atan2(offset.x, offset.z)));
    const polar = Math.round(
      THREE.MathUtils.radToDeg(Math.acos(THREE.MathUtils.clamp(offset.y / length, -1, 1))),
    );
    setAzDraft(String(azimuth));
    setElDraft(String(90 - polar));
    commit({
      ...document,
      scene: {
        ...document.scene,
        default_view_azimuth_deg: azimuth,
        default_view_polar_deg: polar,
      },
    });
    notify('Opening view saved');
  }

  function applyOpeningAngles() {
    if (!document || !orbitRef.current) return;
    const az = Number(azDraft);
    const el = Number(elDraft);
    if (!Number.isFinite(az) || !Number.isFinite(el)) {
      notify('Enter valid numbers for azimuth and elevation');
      return;
    }
    const clampedAz = Math.max(-360, Math.min(360, Math.round(az)));
    const clampedEl = Math.max(-85, Math.min(85, Math.round(el)));
    const polar = 90 - clampedEl;
    const controls = orbitRef.current;
    const offset = controls.object.position.clone().sub(controls.target);
    const spherical = new THREE.Spherical(
      Math.max(offset.length(), 1),
      THREE.MathUtils.degToRad(polar),
      THREE.MathUtils.degToRad(clampedAz),
    );
    controls.object.position
      .copy(controls.target)
      .add(new THREE.Vector3().setFromSpherical(spherical));
    controls.update();
    commit({
      ...document,
      scene: {
        ...document.scene,
        default_view_azimuth_deg: clampedAz,
        default_view_polar_deg: polar,
      },
    });
    notify('Opening view updated');
  }

  function resetCamera() {
    if (!loaded || !orbitRef.current) return;
    const box = new THREE.Box3().setFromObject(loaded.scene);
    const center = box.getCenter(new THREE.Vector3());
    const size = box.getSize(new THREE.Vector3());
    const maxDim = Math.max(size.x, size.y, size.z, 0.5);
    const dist = maxDim * 2.1;
    const az = document?.scene.default_view_azimuth_deg ?? 30;
    const polar = document?.scene.default_view_polar_deg ?? 68;
    const spherical = new THREE.Spherical(
      dist,
      THREE.MathUtils.degToRad(polar),
      THREE.MathUtils.degToRad(az),
    );
    orbitRef.current.target.copy(center);
    orbitRef.current.object.position
      .copy(center)
      .add(new THREE.Vector3().setFromSpherical(spherical));
    orbitRef.current.update();
    setCameraResetTick((tick) => tick + 1);
    notify('Camera reset');
  }

  function capturePreview() {
    if (!document || !rendererRef.current) return;
    try {
      if (renderSceneRef.current && renderCameraRef.current)
        rendererRef.current.render(renderSceneRef.current, renderCameraRef.current);
      const thumbnail = rendererRef.current.domElement.toDataURL('image/jpeg', 0.82);
      commit({ ...document, thumbnail });
      notify('Lesson thumbnail captured');
    } catch {
      setError('Could not capture the preview. Try again after the model finishes rendering.');
    }
  }

  function answerQuiz() {
    if (!document || !quizSelection) return;
    const question = document.quizQuestions[quizQuestion];
    if (!question) return;
    const expected = document.annotations.find((item) => item.id === question.annotation_id);
    const correct = quizSelection === expected?.id;
    if (correct) setQuizCorrectCount((count) => count + 1);
    setQuizScore({
      correct,
      answer: expected?.label ?? 'the correct point',
    });
  }

  const currentQuestion = document?.quizQuestions[quizQuestion];
  const guideSteps: AnnotationGuideStep[] = document
    ? [
        {
          key: 'look',
          title: 'Look around the model',
          how: 'Drag to rotate, scroll to zoom, and right-drag (or use two fingers) to pan. Explore the model before choosing what to teach.',
          target: 'canvas',
          done: tourViewedModel,
        },
        {
          key: 'view',
          title: 'Choose the opening view',
          how: 'Set the angle and distance learners should see first. You can save the current camera position at any time.',
          target: 'set-view',
          tab: 'camera',
          done: document.scene.default_view_azimuth_deg != null,
        },
        {
          key: 'label1',
          title: 'Add the first teaching point',
          how: 'Choose Add teaching point, then click the exact surface or part you want to explain.',
          target: 'add-label',
          tab: 'labels',
          done: ordered.length >= 1,
        },
        {
          key: 'text',
          title: 'Explain what learners should notice',
          how: 'Give the point a clear label, a short heading, and a useful explanation. Add translations when your lesson needs them.',
          target: 'inspector',
          tab: 'labels',
          done: ordered.some((item) =>
            document.translations.some(
              (t) => t.annotation_id === item.id && t.body.trim().length > 10,
            ),
          ),
        },
        {
          key: 'label3',
          title: 'Order the rest of the tour',
          how: 'Add more points and move them up or down to create the sequence you will teach.',
          target: 'add-label',
          tab: 'labels',
          done: ordered.length >= 3,
        },
        {
          key: 'effect',
          title: 'Make an important part stand out',
          how: 'Attach a point to a model part and choose Pulse, Isolate, X-ray, or Explode to focus attention.',
          target: 'effect',
          tab: 'labels',
          optional: true,
          done: ordered.some((item) => item.visual_effect && item.visual_effect !== 'none'),
        },
        ...(loaded?.animations.length
          ? [
              {
                key: 'anim',
                title: 'Set up model animation',
                how: 'Rename clips, set a default, and preview the motion at a useful speed.',
                target: 'animation',
                tab: 'animation' as const,
                optional: true,
                done:
                  document.scene.default_animation_index != null &&
                  document.scene.default_animation_index >= 0,
              },
            ]
          : []),
        {
          key: 'light',
          title: 'Tune the lighting',
          how: 'Adjust the key light position and intensity, then save the setup for learners.',
          target: 'save-lighting',
          tab: 'lighting',
          optional: true,
          done: lightingSaved,
        },
        {
          key: 'quiz',
          title: 'Add a learner check',
          how: 'Create identify or locate questions for labelled parts. Reorder them and preview the quiz in Practice.',
          target: 'tab-quiz',
          tab: 'practice',
          done: document.quizQuestions.length > 0,
        },
        {
          key: 'details',
          title: 'Finish lesson details and credit',
          how: 'Add the subject, topic, description, teacher name, and model attribution so learners know what they are viewing.',
          target: 'details',
          tab: 'details',
          done: !!(document.scene.description || document.scene.category),
        },
        {
          key: 'play',
          title: 'Preview the learner experience',
          how: 'Walk through the guided tour, try the animation and practice questions, and check the lesson at learner size.',
          target: 'play',
          done: previewed,
        },
        {
          key: 'download',
          title: 'Save a portable lesson copy',
          how: 'Export a .3dexperience backup that includes the lesson content and model file.',
          target: 'download',
          done: downloadedCopy,
        },
      ]
    : [];
  function formatTimecode(seconds: number) {
    const safe = Number.isFinite(seconds) && seconds > 0 ? seconds : 0;
    const mins = Math.floor(safe / 60);
    const secs = (safe % 60).toFixed(1).padStart(4, '0');
    return `${mins}:${secs}`;
  }
  function commitTitleRename() {
    setEditingTitle(false);
    const trimmed = titleDraft.trim();
    if (!document || !trimmed || trimmed === document.scene.title) {
      setTitleDraft(document?.scene.title ?? title);
      return;
    }
    commit({ ...document, scene: { ...document.scene, title: trimmed } });
  }
  function showGuideStep(step: AnnotationGuideStep) {
    if (step.tab === 'details') {
      setDetailsOpen(true);
    } else if (step.tab) {
      setActiveTab(step.tab);
    }
    if (step.key === 'play') {
      setPreviewed(true);
      setPreviewMode(true);
      setLearnerTab('explore');
      return;
    }
    let targetKey = step.target;
    let delay = step.tab ? 100 : 0;
    // The inspector and effect controls exist only while a teaching point is selected.
    if (targetKey === 'inspector' || targetKey === 'effect') {
      if (!ordered.length) {
        notify('Add a teaching point first — then you can edit it here.');
        setActiveTab('labels');
        targetKey = 'add-label';
      } else if (!selected) {
        setSelectedId(ordered[0]!.id);
        delay = 180;
      }
    }
    if (targetKey === 'canvas') notify('Drag to rotate, scroll to zoom, right-drag to pan.');
    window.setTimeout(() => {
      const target = window.document.querySelector<HTMLElement>(
        `[data-guide-target="${targetKey}"]`,
      );
      if (!target) return;
      target.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      target.focus({ preventScroll: true });
      target.classList.remove('is-guide-highlight');
      // Restart the pulse when the same step is shown twice in a row.
      void target.offsetWidth;
      target.classList.add('is-guide-highlight');
      window.setTimeout(() => target.classList.remove('is-guide-highlight'), 2400);
    }, delay);
  }
  const options = currentQuestion
    ? [currentQuestion.annotation_id, ...currentQuestion.distractor_ids]
        .map((id) => document?.annotations.find((item) => item.id === id))
        .filter((item): item is Annotation => !!item)
    : [];
  const learningMode = mode === 'play' || previewMode;
  // While a practice question is open, the model must not reveal its answer.
  const practiceConcealed =
    learningMode && learnerTab === 'practice' && !!currentQuestion && !quizScore && !quizFinished;
  const practiceTargetId =
    learningMode && learnerTab === 'practice' && currentQuestion?.question_type === 'identify'
      ? currentQuestion.annotation_id
      : '';

  useEffect(() => {
    // Point the camera at the part being asked about, without naming it.
    if (practiceTargetId) selectLearnerPoint(practiceTargetId);
  }, [practiceTargetId, quizQuestion]);

  useEffect(() => {
    setSpeechAvailable(typeof window !== 'undefined' && 'speechSynthesis' in window);
  }, []);

  function toggleReadAloud() {
    if (!('speechSynthesis' in window)) return;
    if (readAloud) {
      window.speechSynthesis.cancel();
      setReadAloud(false);
      return;
    }
    const text =
      learnerTab === 'practice'
        ? currentQuestion?.question_type === 'locate'
          ? `Find this part on the model. ${document?.translations.find((item) => item.annotation_id === currentQuestion?.annotation_id && item.language_code === document.scene.default_language)?.title ?? ''}`
          : 'Which part is highlighted? Look at the marked point on the model, then choose its name.'
        : `${document?.translations.find((item) => item.annotation_id === ordered[activeStep]?.id && item.language_code === document.scene.default_language)?.title ?? ''}. ${document?.translations.find((item) => item.annotation_id === ordered[activeStep]?.id && item.language_code === document.scene.default_language)?.body ?? ''}`;
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.onend = () => setReadAloud(false);
    utterance.onerror = () => setReadAloud(false);
    window.speechSynthesis.cancel();
    window.speechSynthesis.speak(utterance);
    setReadAloud(true);
  }

  function answerLocation(hit: SurfaceHit) {
    if (!document || !currentQuestion || currentQuestion.question_type !== 'locate') return;
    const expected = document.annotations.find((item) => item.id === currentQuestion.annotation_id);
    if (!expected) return;
    const sameMesh =
      !!expected.mesh_path?.length && expected.mesh_path.join('/') === hit.path.join('/');
    const expectedPoint = new THREE.Vector3(
      expected.position.x,
      expected.position.y,
      expected.position.z,
    );
    const modelSize = new THREE.Box3()
      .setFromObject(loaded?.scene ?? new THREE.Object3D())
      .getSize(new THREE.Vector3())
      .length();
    const nearPoint = expectedPoint.distanceTo(hit.position) < Math.max(0.12, modelSize * 0.06);
    setSelectedId(expected.id);
    setQuizSelection(sameMesh || nearPoint ? expected.id : 'incorrect-location');
    if (sameMesh || nearPoint) setQuizCorrectCount((count) => count + 1);
    setQuizScore({ correct: sameMesh || nearPoint, answer: expected.label || 'the correct point' });
    focusPoint(expected.id);
  }

  function beginAddPoint() {
    setPlacingNew(true);
    setPlacing(true);
  }
  function beginMovePoint() {
    setPlacingNew(false);
    setPlacing(true);
  }
  function cancelPlacement() {
    setPlacing(false);
    setPlacingNew(false);
  }
  function closeStudio() {
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = null;
    const pending = pendingChange.current;
    pendingChange.current = null;
    if (pending) callback.current?.(pending.document, pending.model, pending.newModel);
    onClose?.();
  }

  async function toggleFullscreen() {
    try {
      if (window.document.fullscreenElement) await window.document.exitFullscreen();
      else await studioRef.current?.requestFullscreen();
    } catch {
      setError('Fullscreen is unavailable in this browser.');
    }
  }

  function focusPoint(id: string) {
    const point = document?.annotations.find((item) => item.id === id);
    const controls = orbitRef.current;
    if (!point || !controls) return;
    const target = new THREE.Vector3(point.position.x, point.position.y, point.position.z);
    const offset = controls.object.position.clone().sub(controls.target);
    if (offset.length() < 0.1) offset.set(2.5, 1.8, 3);
    controls.target.copy(target);
    controls.object.position.copy(target).add(offset);
    controls.update();
  }

  function selectLearnerPoint(id: string) {
    setSelectedId(id);
    const index = ordered.findIndex((item) => item.id === id);
    if (index >= 0) setActiveStep(index);
    focusPoint(id);
  }

  function goToStep(index: number) {
    const next = Math.max(0, Math.min(ordered.length - 1, index));
    const point = ordered[next];
    if (!point) return;
    setActiveStep(next);
    selectLearnerPoint(point.id);
  }

  useEffect(() => {
    const handleEditorKeys = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      if (detailsOpen) {
        setDetailsOpen(false);
        return;
      }
      if (placing) {
        cancelPlacement();
        return;
      }
      if (learningMode) {
        if (previewMode) setPreviewMode(false);
        else onClose?.();
      }
    };
    window.addEventListener('keydown', handleEditorKeys);
    return () => window.removeEventListener('keydown', handleEditorKeys);
  }, [detailsOpen, placing, learningMode, previewMode, onClose]);

  useEffect(() => {
    if (!learningMode) return;
    const handleKeys = (event: KeyboardEvent) => {
      if (
        learnerTab !== 'explore' ||
        (event.target instanceof HTMLElement && /INPUT|TEXTAREA|SELECT/.test(event.target.tagName))
      )
        return;
      if (event.key === 'ArrowRight') goToStep(activeStep + 1);
      if (event.key === 'ArrowLeft') goToStep(activeStep - 1);
    };
    window.addEventListener('keydown', handleKeys);
    return () => window.removeEventListener('keydown', handleKeys);
  }, [learningMode, learnerTab, activeStep, ordered]);

  const activeClip =
    loaded && loaded.animations.length
      ? (loaded.animations[
          Math.max(0, clipIndex >= 0 ? clipIndex : (document?.scene.default_animation_index ?? 0))
        ] ?? loaded.animations[0])
      : undefined;
  const activeClipIdx =
    clipIndex >= 0 ? clipIndex : Math.max(0, document?.scene.default_animation_index ?? 0);
  const railItems: readonly {
    id: 'assistant' | 'camera' | 'lighting' | 'labels' | 'animation' | 'quiz' | 'details';
    label: string;
    title: string;
    Icon: typeof Camera;
    tour: string;
  }[] = [
    {
      id: 'assistant',
      label: 'AI',
      title: 'AI assistant — label, rewrite, translate, quiz',
      Icon: Sparkles,
      tour: 'assistant',
    },
    { id: 'camera', label: 'Camera', title: 'Camera', Icon: Camera, tour: 'set-view' },
    { id: 'lighting', label: 'Lighting', title: 'Lighting', Icon: Sun, tour: 'save-lighting' },
    { id: 'labels', label: 'Labels', title: 'Labels', Icon: Tag, tour: 'add-label' },
    { id: 'animation', label: 'Animation', title: 'Animation', Icon: Repeat, tour: 'animation' },
    { id: 'quiz', label: 'Quiz', title: 'Quiz', Icon: ClipboardCheck, tour: 'tab-quiz' },
    {
      id: 'details',
      label: 'Details',
      title: 'Lesson details and credits',
      Icon: FileText,
      tour: 'details',
    },
  ];
  const activeRailId = detailsOpen ? 'details' : activeTab === 'practice' ? 'quiz' : activeTab;
  const saveLabel = saveStatus === 'saving' ? 'Saving changes…' : 'Saved to workspace';

  return (
    <div ref={studioRef} className={`annotation-native ${learningMode ? 'is-learning' : ''}`}>
      <input
        ref={packageInput}
        type="file"
        accept=".3dexperience,.zip"
        hidden
        onChange={(event) => {
          void importLessonFile(event.target.files?.[0]);
          event.currentTarget.value = '';
        }}
      />
      <input
        ref={sourceInput}
        type="file"
        accept=".glb,.gltf,.obj,.stl,.ply,.fbx,.dae,.3mf,.zip"
        multiple
        hidden
        onChange={(event) => {
          void importFile(event.target.files);
          event.currentTarget.value = '';
        }}
      />
      {!learningMode ? (
        <header className="studio-topbar">
          <div className="studio-topbar-left">
            <span className="studio-brand-mark" aria-hidden="true">
              <BrandLogo variant="dark" size={28} />
            </span>
            {onClose && (
              <button
                type="button"
                className="studio-back-btn"
                onClick={closeStudio}
                title="Back to lessons"
              >
                <ArrowLeft size={14} />
                <span>Done</span>
              </button>
            )}
            <span className="studio-topbar-divider" aria-hidden="true" />
            {editingTitle && document ? (
              <input
                type="text"
                autoFocus
                className="studio-title-input"
                maxLength={500}
                value={titleDraft}
                aria-label="Lesson title"
                onChange={(event) => setTitleDraft(event.target.value)}
                onBlur={commitTitleRename}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') commitTitleRename();
                  if (event.key === 'Escape') {
                    setTitleDraft(document.scene.title);
                    setEditingTitle(false);
                  }
                }}
              />
            ) : (
              <button
                type="button"
                className="studio-title-btn"
                title={document ? 'Click to rename' : undefined}
                onClick={() => {
                  if (!document) return;
                  setTitleDraft(document.scene.title);
                  setEditingTitle(true);
                }}
              >
                <strong>{document?.scene.title ?? title}</strong>
              </button>
            )}
          </div>

          <div className="studio-topbar-center">
            <button
              type="button"
              className="studio-ghost-icon"
              title={undoState ? 'Undo' : 'Nothing to undo'}
              aria-label="Undo annotation change"
              disabled={!undoState}
              onClick={undo}
            >
              <RotateCcw size={15} />
            </button>
            <button
              type="button"
              className="studio-ghost-icon"
              title={redoState ? 'Redo' : 'Nothing to redo'}
              aria-label="Redo annotation change"
              disabled={!redoState}
              onClick={redoChange}
            >
              <RotateCw size={15} />
            </button>
          </div>

          <div className="studio-topbar-right">
            <span
              className={`studio-save-dot${saveStatus === 'saving' ? ' is-saving' : ''}`}
              title={saveLabel}
              aria-label={saveLabel}
            />
            <button
              type="button"
              className={`studio-guide-btn${guideVisible ? ' is-active' : ''}`}
              title="Step-by-step guide"
              aria-pressed={guideVisible}
              onClick={() => setGuideVisible((value) => !value)}
            >
              <Sparkles size={13} />
              <span>Guide</span>
            </button>
            <button
              type="button"
              className="studio-top-secondary"
              title="Open a .3dexperience file"
              aria-label="Open lesson file"
              onClick={() => packageInput.current?.click()}
            >
              <Upload size={13} />
              <span className="studio-hide-sm">Open</span>
            </button>
            <button
              type="button"
              className="studio-top-secondary"
              title="Save a copy of this lesson as a .3dexperience file"
              aria-label="Download lesson file"
              data-guide-target="download"
              disabled={!modelBlob || !document}
              onClick={() => void downloadLessonFile()}
            >
              <Download size={13} />
              <span>Download lesson</span>
            </button>
            <button
              type="button"
              className="studio-play-btn"
              title="Present this lesson to your class"
              data-guide-target="play"
              disabled={!loaded || !document}
              onClick={() => {
                setPreviewed(true);
                setPreviewMode(true);
                setLearnerTab('explore');
              }}
            >
              <Play size={13} fill="currentColor" />
              <span>Play</span>
            </button>
          </div>
        </header>
      ) : (
        <header className="annotation-learning-toolbar">
          <div>
            <span className="studio-brand-mark" aria-hidden="true">
              <BrandLogo variant="light" size={28} />
            </span>
            <div>
              <strong>{document?.scene.title ?? title}</strong>
              <span>
                {document?.author_name ? `By ${document.author_name} · ` : ''}Interactive 3D lesson
              </span>
            </div>
          </div>
          <nav aria-label="3D lesson modes">
            <button
              type="button"
              aria-pressed={learnerTab === 'explore'}
              onClick={() => setLearnerTab('explore')}
            >
              <Eye size={14} /> Explore
            </button>
            {!!document?.quizQuestions.length && (
              <button
                type="button"
                aria-pressed={learnerTab === 'practice'}
                onClick={() => {
                  setLearnerTab('practice');
                  setQuizScore(null);
                }}
              >
                <CircleHelp size={14} /> Practice
              </button>
            )}
          </nav>
          {!!loaded?.animations.length && (
            <div className="annotation-playback-controls">
              <button
                type="button"
                className="annotation-toolbar-button"
                aria-label={learnerPlaying ? 'Pause animation' : 'Play animation'}
                onClick={() => {
                  if (learnerPlaying) setClipIndex(-1);
                  else setClipIndex(Math.max(0, document?.scene.default_animation_index ?? 0));
                  setLearnerPlaying((playing) => !playing);
                }}
              >
                {learnerPlaying ? <Pause size={14} /> : <Play size={14} />}
              </button>
              <div className="studio-speed-pills" role="group" aria-label="Animation speed">
                {[0.25, 0.5, 1, 2].map((speed) => (
                  <button
                    key={speed}
                    type="button"
                    aria-pressed={playbackSpeed === speed}
                    onClick={() => setPlaybackSpeed(speed)}
                  >
                    {speed}×
                  </button>
                ))}
              </div>
            </div>
          )}
          <div className="annotation-learner-tools">
            <div className="studio-label-mode-pills" role="group" aria-label="Label display style">
              {(
                [
                  ['callouts', 'Callouts'],
                  ['pins', 'Pins'],
                  ['active', 'Focus'],
                ] as const
              ).map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={annotationVisibility && labelDisplayMode === value}
                  onClick={() => {
                    setAnnotationVisibility(true);
                    setLabelDisplayMode(value);
                  }}
                >
                  {label}
                </button>
              ))}
            </div>
            <button
              type="button"
              className="annotation-toolbar-button"
              title={annotationVisibility ? 'Hide annotations' : 'Show annotations'}
              aria-label={annotationVisibility ? 'Hide teaching points' : 'Show teaching points'}
              aria-pressed={annotationVisibility}
              onClick={() => setAnnotationVisibility((value) => !value)}
            >
              <MapPin size={14} />
            </button>
            {speechAvailable && (
              <button
                type="button"
                className="annotation-toolbar-button"
                title={readAloud ? 'Stop narration' : 'Read aloud'}
                aria-label={readAloud ? 'Stop narration' : 'Read this point aloud'}
                aria-pressed={readAloud}
                onClick={toggleReadAloud}
              >
                {readAloud ? <Pause size={14} /> : <Volume2 size={14} />}
              </button>
            )}
            {(loaded?.animations.length ?? 0) > 0 && (
              <button
                type="button"
                className="annotation-toolbar-button"
                title="Restart animation"
                aria-label="Restart model animation"
                onClick={() => {
                  setClipIndex(-1);
                  setAnimationTime(0);
                  setTimeout(() => setClipIndex(document?.scene.default_animation_index ?? 0), 20);
                }}
              >
                <RotateCcw size={14} />
              </button>
            )}
          </div>
          {previewMode && (
            <button
              type="button"
              className="annotation-secondary-button"
              onClick={() => setPreviewMode(false)}
            >
              <ArrowLeft size={13} /> Back to editing
            </button>
          )}
          <button
            type="button"
            className="annotation-toolbar-button"
            aria-label={isFullscreen ? 'Exit full screen' : 'Full screen'}
            title={isFullscreen ? 'Exit full screen' : 'Full screen'}
            onClick={() => void toggleFullscreen()}
          >
            <Maximize2 size={14} />
          </button>
          {onClose && (
            <button
              type="button"
              className="annotation-toolbar-button"
              aria-label="Close 3D lesson"
              onClick={closeStudio}
            >
              <X size={15} />
            </button>
          )}
        </header>
      )}

      {loading && (
        <div className="annotation-native-loading" role="status">
          <span />
          Opening the 3D model…
        </div>
      )}
      {error && (
        <div className="annotation-native-error" role="alert">
          {error}
          <button
            type="button"
            onClick={() => {
              setError('');
              if (modelUrl) window.location.reload();
              else fileRef.current?.click();
            }}
          >
            Try again
          </button>
        </div>
      )}

      {!loaded && !loading && !modelUrl ? (
        <div className="studio-import-stage">
          <div className="studio-import-card">
            <div className="studio-import-head">
              <h2>New lesson</h2>
              {onClose && (
                <button
                  type="button"
                  className="studio-ghost-icon"
                  aria-label="Close"
                  onClick={closeStudio}
                >
                  <X size={16} />
                </button>
              )}
            </div>
            <div
              className="studio-dropzone"
              role="button"
              tabIndex={0}
              onClick={() => fileRef.current?.click()}
              onKeyDown={(event) => {
                if (event.key === 'Enter' || event.key === ' ') {
                  event.preventDefault();
                  fileRef.current?.click();
                }
              }}
              onDragOver={(event) => event.preventDefault()}
              onDrop={(event) => {
                event.preventDefault();
                void importFile(event.dataTransfer.files);
              }}
            >
              <Upload size={26} />
              <strong>Drop your downloaded model here</strong>
              <span>
                or click to choose the file. For a .gltf, select it together with its .bin and
                texture files.
              </span>
              <small>
                GLB, GLTF + files, OBJ + MTL, STL, PLY, FBX, DAE, 3MF or Sketchfab ZIP · up to 50 MB
              </small>
            </div>
            <input
              ref={fileRef}
              type="file"
              accept=".glb,.gltf,.obj,.stl,.ply,.fbx,.dae,.3mf,.zip"
              multiple
              hidden
              onChange={(event) => {
                void importFile(event.target.files);
                event.currentTarget.value = '';
              }}
            />
            <div className="studio-practice-section">
              <p>Or start with a practice model</p>
              <div className="studio-practice-grid">
                {practiceModels.map((model) => (
                  <button
                    key={model.id}
                    type="button"
                    onClick={() => void startPracticeModel(model)}
                  >
                    <span className="studio-practice-badge" aria-hidden="true">
                      <Move3D size={15} />
                    </span>
                    <strong>{model.title}</strong>
                    <span>
                      {model.subject} · {model.note}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      ) : loaded && document ? (
        !learningMode ? (
          <>
            <div className="studio-editor-shell">
              <nav className="studio-icon-rail" aria-label="Editor tools">
                {railItems.map(({ id, label, title: btnTitle, Icon, tour }) => {
                  const isActive = activeRailId === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      title={btnTitle}
                      data-tour={`tab-${tour}`}
                      aria-pressed={isActive}
                      className={`studio-rail-btn${isActive ? ' is-active' : ''}`}
                      onClick={() => {
                        if (id === 'details') setDetailsOpen(true);
                        else if (id === 'quiz') setActiveTab('practice');
                        else setActiveTab(id);
                      }}
                    >
                      <Icon size={17} />
                      <span>{label}</span>
                    </button>
                  );
                })}
              </nav>

              <aside className="studio-tool-drawer" aria-label="Active tool panel">
                {activeTab === 'assistant' && (
                  <StudioAssistantPanel
                    buildContext={assistantContext}
                    onApply={applyAssistantActions}
                    disabled={mode !== 'edit'}
                    labelName={(id) => {
                      const item = document.annotations.find((entry) => entry.id === id);
                      return (
                        item?.label ||
                        translationFor(id, document.scene.default_language)?.title ||
                        'label'
                      );
                    }}
                    partName={(path) =>
                      assistantParts.find((part) => part.path === path)?.name ??
                      path.split('/').at(-1) ??
                      path
                    }
                  />
                )}
                {activeTab === 'camera' && (
                  <div className="studio-drawer-inner" data-guide-target="set-view">
                    <header className="studio-drawer-head">
                      <Camera size={13} />
                      <span>CAMERA</span>
                    </header>
                    <div className="studio-drawer-body">
                      <p className="studio-drawer-note">
                        Drag on the model to orbit, or type exact angles below — then save it as the
                        view students see first.
                      </p>
                      <label className="studio-field">
                        <span>AZIMUTH — LEFT / RIGHT (°)</span>
                        <input
                          type="number"
                          value={azDraft}
                          onChange={(event) => setAzDraft(event.target.value)}
                          onBlur={applyOpeningAngles}
                          onKeyDown={(event) => {
                            if (event.key === 'Enter') applyOpeningAngles();
                          }}
                        />
                      </label>
                      <label className="studio-field">
                        <span>ELEVATION — UP / DOWN (°)</span>
                        <input
                          type="number"
                          min={-85}
                          max={85}
                          value={elDraft}
                          onChange={(event) => setElDraft(event.target.value)}
                          onBlur={applyOpeningAngles}
                          onKeyDown={(event) => {
                            if (event.key === 'Enter') applyOpeningAngles();
                          }}
                        />
                      </label>
                      <button
                        type="button"
                        className="studio-btn-primary studio-btn-block"
                        onClick={saveOpeningView}
                      >
                        Save as Opening View
                      </button>
                      <div className="studio-drawer-row-actions">
                        <button
                          type="button"
                          className="studio-btn-secondary"
                          title="Reset camera view"
                          onClick={resetCamera}
                        >
                          <RotateCcw size={13} /> Reset
                        </button>
                        <button
                          type="button"
                          className="studio-btn-secondary"
                          title="Capture lesson thumbnail"
                          onClick={capturePreview}
                        >
                          <Camera size={13} /> Snapshot
                        </button>
                      </div>
                      {document.thumbnail && (
                        <img
                          className="annotation-scene-preview"
                          src={document.thumbnail}
                          alt="Captured lesson thumbnail"
                        />
                      )}
                    </div>
                  </div>
                )}

                {activeTab === 'lighting' && (
                  <div className="studio-drawer-inner">
                    <header className="studio-drawer-head">
                      <Sun size={13} />
                      <span>LIGHT</span>
                    </header>
                    <div className="studio-drawer-body">
                      <p className="studio-drawer-note">
                        Adjust the main light and overall brightness. Changes preview live on the
                        model.
                      </p>
                      <div className="studio-field">
                        <span>LIGHT POSITION</span>
                        <div className="studio-xyz-grid">
                          {(['x', 'y', 'z'] as const).map((axis) => (
                            <label key={axis} className="studio-xyz-cell">
                              <small>{axis.toUpperCase()}</small>
                              <input
                                type="number"
                                step="0.5"
                                aria-label={`Light position ${axis.toUpperCase()}`}
                                value={
                                  document.scene.light_position?.[axis] ??
                                  { x: 4, y: 6, z: 5 }[axis]
                                }
                                onChange={(event) => {
                                  const raw = Number(event.target.value);
                                  if (!Number.isFinite(raw)) return;
                                  const position = document.scene.light_position ?? {
                                    x: 4,
                                    y: 6,
                                    z: 5,
                                  };
                                  commit({
                                    ...document,
                                    scene: {
                                      ...document.scene,
                                      light_position: {
                                        ...position,
                                        [axis]: raw,
                                      },
                                    },
                                  });
                                  setLightingSaved(false);
                                }}
                              />
                            </label>
                          ))}
                        </div>
                      </div>
                      <label className="studio-field">
                        <span>
                          LIGHT INTENSITY · {(document.scene.light_intensity ?? 3).toFixed(1)}
                        </span>
                        <input
                          type="number"
                          min="0"
                          max="10"
                          step="0.1"
                          value={Math.round((document.scene.light_intensity ?? 3) * 100) / 100}
                          onChange={(event) => {
                            const raw = Number(event.target.value);
                            if (!Number.isFinite(raw)) return;
                            commit({
                              ...document,
                              scene: {
                                ...document.scene,
                                light_intensity: Math.max(0, Math.min(10, raw)),
                              },
                            });
                            setLightingSaved(false);
                          }}
                        />
                        <input
                          type="range"
                          min="0"
                          max="8"
                          step="0.1"
                          aria-label="Light intensity slider"
                          className="studio-range"
                          value={Math.round((document.scene.light_intensity ?? 3) * 100) / 100}
                          onChange={(event) => {
                            commit({
                              ...document,
                              scene: {
                                ...document.scene,
                                light_intensity: Number(event.target.value),
                              },
                            });
                            setLightingSaved(false);
                          }}
                        />
                      </label>
                      <label className="studio-field">
                        <span>
                          AMBIENT BRIGHTNESS ·{' '}
                          {(document.scene.ambient_intensity ?? 1.25).toFixed(1)}
                        </span>
                        <input
                          type="number"
                          min="0"
                          max="5"
                          step="0.1"
                          value={Math.round((document.scene.ambient_intensity ?? 1.25) * 100) / 100}
                          onChange={(event) => {
                            const raw = Number(event.target.value);
                            if (!Number.isFinite(raw)) return;
                            commit({
                              ...document,
                              scene: {
                                ...document.scene,
                                ambient_intensity: Math.max(0, Math.min(5, raw)),
                              },
                            });
                            setLightingSaved(false);
                          }}
                        />
                        <input
                          type="range"
                          min="0"
                          max="4"
                          step="0.1"
                          aria-label="Ambient brightness slider"
                          className="studio-range"
                          value={Math.round((document.scene.ambient_intensity ?? 1.25) * 100) / 100}
                          onChange={(event) => {
                            commit({
                              ...document,
                              scene: {
                                ...document.scene,
                                ambient_intensity: Number(event.target.value),
                              },
                            });
                            setLightingSaved(false);
                          }}
                        />
                      </label>
                      <button
                        data-guide-target="save-lighting"
                        type="button"
                        className="studio-btn-primary studio-btn-block"
                        onClick={() => {
                          commit(document);
                          setLightingSaved(true);
                          notify('Lighting saved');
                        }}
                      >
                        Save Lighting
                      </button>
                      {lightingSaved && (
                        <p className="studio-saved-note" role="status">
                          Lighting saved with this lesson.
                        </p>
                      )}
                    </div>
                  </div>
                )}

                {activeTab === 'labels' && (
                  <div className="studio-drawer-inner">
                    <header className="studio-drawer-head">
                      <span>LABELS</span>
                    </header>
                    <div className="studio-drawer-body">
                      {ordered.length ? (
                        <ol className="studio-label-list">
                          {ordered.map((item, index) => (
                            <li key={item.id}>
                              <button
                                type="button"
                                className={selectedId === item.id ? 'is-selected' : ''}
                                onClick={() => {
                                  setSelectedId(item.id);
                                  focusPoint(item.id);
                                }}
                              >
                                <span
                                  className="studio-label-num"
                                  style={{
                                    backgroundColor:
                                      item.color ??
                                      annotationColors[index % annotationColors.length],
                                  }}
                                >
                                  {index + 1}
                                </span>
                                <span className="studio-label-name">
                                  {item.label || `Label ${index + 1}`}
                                </span>
                              </button>
                              <div className="studio-label-actions">
                                <button
                                  type="button"
                                  aria-label={`Move ${item.label} up`}
                                  disabled={index === 0}
                                  onClick={() => reorder(item.id, -1)}
                                >
                                  <ArrowUp size={12} />
                                </button>
                                <button
                                  type="button"
                                  aria-label={`Move ${item.label} down`}
                                  disabled={index === ordered.length - 1}
                                  onClick={() => reorder(item.id, 1)}
                                >
                                  <ArrowDown size={12} />
                                </button>
                              </div>
                            </li>
                          ))}
                        </ol>
                      ) : (
                        <div className="studio-drawer-empty">
                          <p>
                            No labels yet.
                            <br />
                            Click <strong>+ Add Label</strong> below, then click on the model.
                          </p>
                        </div>
                      )}
                    </div>
                    <footer className="studio-drawer-foot">
                      <button
                        data-guide-target="add-label"
                        type="button"
                        className="studio-btn-primary studio-btn-block"
                        onClick={beginAddPoint}
                      >
                        <Plus size={14} /> Add Label
                      </button>
                    </footer>
                  </div>
                )}

                {activeTab === 'animation' && (
                  <div className="studio-drawer-inner" data-guide-target="animation">
                    <header className="studio-drawer-head">
                      <span>
                        ANIMATIONS · {loaded.animations.length}{' '}
                        {loaded.animations.length === 1 ? 'CLIP' : 'CLIPS'}
                      </span>
                    </header>
                    <div className="studio-drawer-body studio-anim-list-body">
                      {loaded.animations.length ? (
                        <div className="studio-clip-list">
                          {loaded.animations.map((clip, index) => {
                            const name =
                              animationNames[String(index)] ??
                              clip.name ??
                              `Animation ${index + 1}`;
                            const isPlayingClip = clipIndex === index;
                            const isDefault = document.scene.default_animation_index === index;
                            return (
                              <div
                                key={`${clip.name}-${index}`}
                                className={`studio-clip-row${isPlayingClip ? ' is-active' : ''}`}
                              >
                                <button
                                  type="button"
                                  className="studio-clip-play"
                                  aria-label={isPlayingClip ? `Pause ${name}` : `Play ${name}`}
                                  onClick={() => setClipIndex(isPlayingClip ? -1 : index)}
                                >
                                  {isPlayingClip ? (
                                    <Pause size={12} fill="currentColor" />
                                  ) : (
                                    <Play size={12} fill="currentColor" />
                                  )}
                                </button>
                                <div className="studio-clip-meta">
                                  {animationRename === index ? (
                                    <input
                                      autoFocus
                                      className="studio-clip-input"
                                      value={name}
                                      aria-label="Animation name"
                                      onChange={(event) =>
                                        setAnimationNames((values) => ({
                                          ...values,
                                          [String(index)]: event.target.value,
                                        }))
                                      }
                                      onBlur={() => {
                                        commit({
                                          ...document,
                                          scene: {
                                            ...document.scene,
                                            animation_names: animationNames,
                                          },
                                        });
                                        setAnimationRename(null);
                                      }}
                                      onKeyDown={(event) => {
                                        if (event.key === 'Enter')
                                          (event.target as HTMLInputElement).blur();
                                      }}
                                    />
                                  ) : (
                                    <button
                                      type="button"
                                      className="studio-clip-name"
                                      title="Click to rename"
                                      onClick={() => setAnimationRename(index)}
                                    >
                                      <span>{name}</span>
                                      <Pencil size={11} />
                                    </button>
                                  )}
                                  <small>{clip.duration.toFixed(2)}s</small>
                                </div>
                                <button
                                  type="button"
                                  className={`studio-clip-star${isDefault ? ' is-default' : ''}`}
                                  title="Set as default animation"
                                  aria-label="Set as opening animation"
                                  aria-pressed={isDefault}
                                  onClick={() =>
                                    commit({
                                      ...document,
                                      scene: {
                                        ...document.scene,
                                        default_animation_index: isDefault ? -1 : index,
                                      },
                                    })
                                  }
                                >
                                  <Star size={13} fill={isDefault ? 'currentColor' : 'none'} />
                                </button>
                              </div>
                            );
                          })}
                        </div>
                      ) : (
                        <div className="studio-drawer-empty">
                          <p>
                            This model has no embedded animation clips. You can still add effects
                            (Pulse, Isolate, X-ray, Explode) to individual labels.
                          </p>
                        </div>
                      )}
                    </div>
                    {activeClip && (
                      <footer className="studio-anim-deck">
                        <input
                          aria-label="Animation position"
                          type="range"
                          min="0"
                          max={activeClip.duration || 1}
                          step="0.01"
                          value={Math.min(animationTime, activeClip.duration)}
                          onChange={(event) => requestSeek(Number(event.target.value))}
                        />
                        <div className="studio-anim-times">
                          <span>{formatTimecode(animationTime)}</span>
                          <span>{formatTimecode(activeClip.duration)}</span>
                        </div>
                        <div className="studio-anim-transport">
                          <button
                            type="button"
                            title="Reset to start"
                            aria-label="Reset animation"
                            onClick={() => requestSeek(0)}
                          >
                            <SkipBack size={13} />
                          </button>
                          <button
                            type="button"
                            title="-0.1s"
                            aria-label="Step animation back 0.1 seconds"
                            onClick={() => requestSeek(Math.max(0, animationTime - 0.1))}
                          >
                            <StepBack size={13} />
                          </button>
                          <button
                            type="button"
                            className="is-primary"
                            title={clipIndex >= 0 ? 'Pause' : 'Play'}
                            aria-label={clipIndex >= 0 ? 'Pause animation' : 'Play animation'}
                            onClick={() => {
                              if (clipIndex >= 0) setClipIndex(-1);
                              else {
                                if (animationTime >= activeClip.duration - 0.02) requestSeek(0);
                                setClipIndex(activeClipIdx);
                              }
                            }}
                          >
                            {clipIndex >= 0 ? (
                              <Pause size={14} fill="currentColor" />
                            ) : (
                              <Play size={14} fill="currentColor" />
                            )}
                          </button>
                          <button
                            type="button"
                            title="+0.1s"
                            aria-label="Step animation forward 0.1 seconds"
                            onClick={() =>
                              requestSeek(Math.min(activeClip.duration, animationTime + 0.1))
                            }
                          >
                            <StepForward size={13} />
                          </button>
                          <button
                            type="button"
                            title="Jump to end"
                            aria-label="Jump to animation end"
                            onClick={() => requestSeek(activeClip.duration)}
                          >
                            <SkipForward size={13} />
                          </button>
                          <button
                            type="button"
                            title="Stop"
                            aria-label="Stop animation"
                            onClick={() => {
                              setClipIndex(-1);
                              requestSeek(0);
                            }}
                          >
                            <RotateCcw size={13} />
                          </button>
                        </div>
                        <div className="studio-anim-bottom-row">
                          <button
                            type="button"
                            className={`studio-loop-btn${animationLoop ? ' is-active' : ''}`}
                            title="Loop animation"
                            aria-label="Loop animation"
                            aria-pressed={animationLoop}
                            onClick={() => setAnimationLoop((value) => !value)}
                          >
                            <Repeat size={13} />
                          </button>
                          <div
                            className="studio-speed-pills"
                            role="group"
                            aria-label="Playback speed"
                          >
                            {[0.25, 0.5, 1, 2].map((speed) => (
                              <button
                                key={speed}
                                type="button"
                                aria-pressed={playbackSpeed === speed}
                                onClick={() => setPlaybackSpeed(speed)}
                              >
                                {speed}×
                              </button>
                            ))}
                          </div>
                        </div>
                      </footer>
                    )}
                  </div>
                )}

                {activeTab === 'practice' && (
                  <div className="studio-drawer-inner" data-guide-target="tab-quiz">
                    <header className="studio-drawer-head">
                      <span>QUIZ</span>
                    </header>
                    <div className="studio-drawer-body">
                      {ordered.length < 2 ? (
                        <div className="studio-drawer-empty">
                          <ClipboardCheck size={24} className="studio-empty-icon" />
                          <p>
                            Add titles to at least <strong>two labels</strong> first — a quiz needs
                            real parts to ask about.
                          </p>
                        </div>
                      ) : (
                        <>
                          {document.quiz && (
                            <label className="studio-field">
                              <span>QUIZ TITLE</span>
                              <input
                                maxLength={500}
                                value={document.quiz.title}
                                onChange={(event) => {
                                  if (document.quiz)
                                    commit({
                                      ...document,
                                      quiz: {
                                        ...document.quiz,
                                        title: event.target.value,
                                        updated_at: new Date().toISOString(),
                                      },
                                    });
                                }}
                              />
                            </label>
                          )}
                          <div className="annotation-quiz-admin-heading">
                            <strong>
                              {document.quizQuestions.length}{' '}
                              {document.quizQuestions.length === 1 ? 'question' : 'questions'}
                            </strong>
                            <button
                              type="button"
                              title="Shuffle wrong-answer choices"
                              onClick={shuffleQuizDistractors}
                              disabled={!document.quizQuestions.length}
                            >
                              Shuffle choices
                            </button>
                          </div>
                          <ol className="annotation-quiz-admin-list">
                            {document.quizQuestions.map((question, index) => {
                              const point = document.annotations.find(
                                (item) => item.id === question.annotation_id,
                              );
                              return (
                                <li key={question.id} className="studio-quiz-card">
                                  <div className="studio-quiz-card-top">
                                    <span>{index + 1}</span>
                                    <strong>{point?.label ?? 'Missing point'}</strong>
                                    <button
                                      type="button"
                                      aria-label={`Remove question for ${point?.label}`}
                                      onClick={() => toggleQuestion(question!.annotation_id, false)}
                                    >
                                      <Trash2 size={12} />
                                    </button>
                                  </div>
                                  <div className="studio-quiz-card-bottom">
                                    <select
                                      aria-label={`Question style for ${point?.label}`}
                                      value={question.question_type}
                                      onChange={(event) =>
                                        updateQuizType(
                                          question.annotation_id,
                                          event.target.value as 'identify' | 'locate',
                                        )
                                      }
                                    >
                                      <option value="identify">Identify</option>
                                      <option value="locate">Locate on model</option>
                                    </select>
                                    <div className="studio-quiz-card-move">
                                      <button
                                        type="button"
                                        aria-label={`Move question ${index + 1} up`}
                                        disabled={!index}
                                        onClick={() => reorderQuiz(question.id, -1)}
                                      >
                                        <ArrowUp size={12} />
                                      </button>
                                      <button
                                        type="button"
                                        aria-label={`Move question ${index + 1} down`}
                                        disabled={index === document.quizQuestions.length - 1}
                                        onClick={() => reorderQuiz(question.id, 1)}
                                      >
                                        <ArrowDown size={12} />
                                      </button>
                                    </div>
                                  </div>
                                </li>
                              );
                            })}
                          </ol>
                          <h4 className="studio-subsection-label">Available labels</h4>
                          <ul className="annotation-practice-points">
                            {ordered.map((item) => {
                              const q = document.quizQuestions.find(
                                (question) => question.annotation_id === item.id,
                              );
                              return (
                                <li key={item.id}>
                                  <label>
                                    <input
                                      type="checkbox"
                                      checked={!!q}
                                      onChange={(event) =>
                                        toggleQuestion(item.id, event.target.checked)
                                      }
                                    />
                                    <span>{item.label}</span>
                                  </label>
                                  {!q && (
                                    <button
                                      type="button"
                                      onClick={() => toggleQuestion(item.id, true)}
                                    >
                                      Add
                                    </button>
                                  )}
                                </li>
                              );
                            })}
                          </ul>
                        </>
                      )}
                    </div>
                    <footer className="studio-drawer-foot">
                      <button
                        type="button"
                        className="studio-btn-secondary studio-btn-block"
                        disabled={ordered.length < 2}
                        onClick={() => {
                          if (!document.quiz) {
                            createQuiz();
                          } else {
                            const unused = ordered.find(
                              (item) =>
                                !document.quizQuestions.some((q) => q.annotation_id === item.id),
                            );
                            if (unused) toggleQuestion(unused.id, true);
                          }
                        }}
                      >
                        <Plus size={14} /> Add Question
                      </button>
                    </footer>
                  </div>
                )}
              </aside>

              <section
                className={`studio-canvas-stage${placing ? ' is-placing' : ''}`}
                aria-label="3D model editing canvas"
                data-guide-target="canvas"
                onPointerUp={() => setTourViewedModel(true)}
              >
                {toastMsg && (
                  <div className="studio-toast" role="status">
                    {toastMsg}
                  </div>
                )}
                <div className="studio-canvas-hud">
                  <div
                    className="studio-label-mode-pills"
                    role="group"
                    aria-label="Label display style"
                  >
                    {(
                      [
                        ['callouts', 'All'],
                        ['pins', 'Pins'],
                        ['active', 'Focus'],
                      ] as const
                    ).map(([value, label]) => (
                      <button
                        key={value}
                        type="button"
                        title={
                          value === 'callouts'
                            ? 'Show all labels with leader lines'
                            : value === 'pins'
                              ? 'Show compact numbered pins'
                              : 'Show selected label only'
                        }
                        aria-pressed={annotationVisibility && labelDisplayMode === value}
                        onClick={() => {
                          setAnnotationVisibility(true);
                          setLabelDisplayMode(value);
                        }}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    className="studio-hud-pill"
                    title="Use the current angle as the opening view"
                    onClick={saveOpeningView}
                  >
                    <Camera size={13} />
                    <span>Set Opening View</span>
                  </button>
                  <button
                    type="button"
                    className={`studio-hud-icon${!annotationVisibility ? ' is-muted' : ''}`}
                    title={annotationVisibility ? 'Hide labels' : 'Show labels'}
                    aria-label={annotationVisibility ? 'Hide labels' : 'Show labels'}
                    aria-pressed={annotationVisibility}
                    onClick={() => setAnnotationVisibility((value) => !value)}
                  >
                    <MapPin size={14} />
                  </button>
                  <button
                    type="button"
                    className="studio-hud-icon"
                    title="Replace 3D model"
                    aria-label="Replace model"
                    onClick={() => sourceInput.current?.click()}
                  >
                    <Upload size={14} />
                  </button>
                  <button
                    type="button"
                    className="studio-hud-icon"
                    title={isFullscreen ? 'Exit full screen' : 'Full screen'}
                    aria-label={isFullscreen ? 'Exit full screen' : 'Full screen'}
                    onClick={() => void toggleFullscreen()}
                  >
                    <Maximize2 size={14} />
                  </button>
                </div>

                <Canvas
                  camera={{ position: [8, 6, 10], fov: 42 }}
                  dpr={[1, 1.75]}
                  gl={{ antialias: true, alpha: false }}
                  onCreated={({ gl, scene, camera }) => {
                    rendererRef.current = gl;
                    renderSceneRef.current = scene;
                    renderCameraRef.current = camera;
                  }}
                >
                  <color attach="background" args={['#f5f3ef']} />
                  <SurfaceModel
                    scene={loaded.scene}
                    animations={loaded.animations}
                    annotation={ordered}
                    showAnnotations={annotationVisibility}
                    animationIndex={clipIndex}
                    playbackSpeed={playbackSpeed}
                    animationLoop={animationLoop}
                    seekRequest={seekRequest}
                    onAnimationTime={setAnimationTime}
                    onSurface={addPoint}
                    selectedId={selectedId}
                    placing={placing}
                    readOnly={false}
                    controlsRef={orbitRef}
                    ambientIntensity={document.scene.ambient_intensity ?? 1.25}
                    keyIntensity={document.scene.light_intensity ?? 3}
                    lightPosition={document.scene.light_position ?? { x: 4, y: 6, z: 5 }}
                    autoRotate={autoRotate}
                    cameraTargetKey={`${document.id}-${cameraResetTick}`}
                    pinRefs={pinRefs}
                    labelDisplayMode={labelDisplayMode}
                  />
                </Canvas>
                <AnnotationPinsOverlay
                  annotations={ordered}
                  selectedId={selectedId}
                  visible={annotationVisibility}
                  displayMode={labelDisplayMode}
                  pinRefs={pinRefs}
                  onSelect={(id) => {
                    setSelectedId(id);
                    focusPoint(id);
                  }}
                />

                {guideVisible && (
                  <div className="studio-floating-guide">
                    <AnnotationStudioGuide
                      steps={guideSteps}
                      skippedKeys={guideSkipped}
                      onShow={showGuideStep}
                      onSkip={(step) =>
                        setGuideSkipped((keys) => [...new Set([...keys, step.key])])
                      }
                      onHide={() => setGuideVisible(false)}
                    />
                  </div>
                )}

                {placing && (
                  <div className="studio-placement-bar" role="status">
                    <MousePointer2 size={14} />
                    <span>
                      Click a surface to{' '}
                      {placingNew
                        ? 'place a label'
                        : selected
                          ? 'move this label'
                          : 'place a label'}
                    </span>
                    <button type="button" onClick={cancelPlacement}>
                      <X size={13} /> Cancel
                    </button>
                  </div>
                )}
              </section>

              <aside
                className="studio-inspector-panel"
                aria-label="Label inspector"
                data-guide-target="inspector"
              >
                <header className="studio-drawer-head">
                  <span>LABEL INSPECTOR</span>
                  {selected && (
                    <button
                      type="button"
                      className="studio-inspector-delete"
                      title="Delete label"
                      aria-label="Delete teaching point"
                      onClick={() => removeAnnotation(selected.id)}
                    >
                      <Trash2 size={14} />
                    </button>
                  )}
                </header>
                {selected && translation ? (
                  <div className="studio-inspector-body">
                    <label className="studio-field">
                      <span>LABEL TITLE</span>
                      <input
                        maxLength={1000}
                        value={selected.label}
                        onChange={(event) =>
                          updateAnnotation(selected.id, { label: event.target.value })
                        }
                      />
                    </label>
                    <fieldset className="annotation-color-field">
                      <legend>MARKER COLOR</legend>
                      <div>
                        {annotationColors.map((color) => (
                          <button
                            key={color}
                            type="button"
                            aria-label={`Set marker color ${color}`}
                            aria-pressed={
                              (selected.color ??
                                annotationColors[
                                  ordered.findIndex((item) => item.id === selected.id) %
                                    annotationColors.length
                                ]) === color
                            }
                            style={{ backgroundColor: color }}
                            onClick={() => updateAnnotation(selected.id, { color })}
                          />
                        ))}
                      </div>
                    </fieldset>
                    <label className="studio-field">
                      <span>ATTACHMENT</span>
                      <select
                        value={selected.pin_mode ?? (selected.mesh_path?.length ? 'mesh' : 'world')}
                        onChange={(event) =>
                          updateAnnotation(selected.id, {
                            pin_mode: event.target.value as 'mesh' | 'world',
                            mesh_path:
                              event.target.value === 'world' ? null : (selected.mesh_path ?? null),
                            mesh_local_position:
                              event.target.value === 'world'
                                ? null
                                : (selected.mesh_local_position ?? null),
                          })
                        }
                      >
                        <option value="mesh">Attach to model part</option>
                        <option value="world">Free-standing pin</option>
                      </select>
                    </label>
                    <label className="studio-field">
                      <span>LANGUAGE</span>
                      <select
                        value={selectedLanguage}
                        onChange={(event) => setSelectedLanguage(event.target.value)}
                      >
                        {document.scene.supported_languages.map((code) => (
                          <option key={code} value={code}>
                            {new Intl.DisplayNames(['en'], { type: 'language' }).of(code) || code}
                          </option>
                        ))}
                      </select>
                    </label>
                    <div className="annotation-language-actions">
                      <select
                        aria-label="Add a language"
                        value=""
                        onChange={(event) => {
                          if (event.target.value) addLanguage(event.target.value);
                        }}
                      >
                        <option value="">Add a language…</option>
                        {LESSON_LANGUAGES.filter(
                          (code) => !document.scene.supported_languages.includes(code),
                        ).map((code) => (
                          <option key={code} value={code}>
                            {new Intl.DisplayNames(['en'], { type: 'language' }).of(code) || code}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        disabled={!speechAvailable}
                        title={
                          speechAvailable
                            ? undefined
                            : 'Read-aloud is not available in this browser'
                        }
                        aria-pressed={inspectorSpeaking}
                        onClick={() => {
                          if (!('speechSynthesis' in window)) return;
                          window.speechSynthesis.cancel();
                          if (inspectorSpeaking) {
                            setInspectorSpeaking(false);
                            return;
                          }
                          const utterance = new SpeechSynthesisUtterance(
                            `${translation.title}. ${translation.body}`,
                          );
                          utterance.lang = selectedLanguage;
                          utterance.onend = () => setInspectorSpeaking(false);
                          utterance.onerror = () => setInspectorSpeaking(false);
                          setInspectorSpeaking(true);
                          window.speechSynthesis.speak(utterance);
                        }}
                      >
                        {inspectorSpeaking ? 'Stop' : 'Listen'}
                      </button>
                    </div>
                    <label className="studio-field">
                      <span>HEADING</span>
                      <input
                        maxLength={20000}
                        value={translation.title}
                        onChange={(event) => updateAnnotation(selected.id, {}, event.target.value)}
                      />
                    </label>
                    <label className="studio-field">
                      <span>EXPLANATION</span>
                      <textarea
                        rows={5}
                        maxLength={100000}
                        value={translation.body}
                        onChange={(event) =>
                          updateAnnotation(selected.id, {}, undefined, event.target.value)
                        }
                        placeholder="Explain what students should learn…"
                      />
                    </label>
                    <label className="studio-field">
                      <span>ASK THE CLASS</span>
                      <textarea
                        rows={2}
                        maxLength={1000}
                        value={translation.ask ?? ''}
                        onChange={(event) =>
                          updateAnnotation(
                            selected.id,
                            {},
                            undefined,
                            undefined,
                            event.target.value,
                          )
                        }
                        placeholder="A question that gets students talking, e.g. “Why is this wall thicker?”"
                      />
                    </label>
                    <label className="studio-field" data-guide-target="effect">
                      <span>EFFECT WHEN SELECTED</span>
                      <select
                        value={selected.visual_effect ?? 'none'}
                        onChange={(event) =>
                          updateAnnotation(selected.id, {
                            visual_effect: event.target.value as NonNullable<
                              Annotation['visual_effect']
                            >,
                          })
                        }
                      >
                        <option value="none">No effect</option>
                        <option value="pulse">Pulse this part</option>
                        <option value="isolate">Focus (isolate) this part</option>
                        <option value="xray">X-ray through the model</option>
                        <option value="explode">Exploded view</option>
                      </select>
                    </label>
                    {!!loaded.animations.length && (
                      <label className="studio-field">
                        <span>ANIMATION ON SELECT</span>
                        <select
                          value={selected.trigger_animation_index ?? -1}
                          onChange={(event) =>
                            updateAnnotation(selected.id, {
                              trigger_animation_index: Number(event.target.value),
                            })
                          }
                        >
                          <option value={-1}>No animation</option>
                          {loaded.animations.map((clip, index) => (
                            <option value={index} key={index}>
                              {animationNames[String(index)] ??
                                (clip.name || `Animation ${index + 1}`)}
                            </option>
                          ))}
                        </select>
                      </label>
                    )}
                    <label className="annotation-check">
                      <input
                        type="checkbox"
                        checked={selected.loop_animation ?? false}
                        onChange={(event) =>
                          updateAnnotation(selected.id, { loop_animation: event.target.checked })
                        }
                      />{' '}
                      Loop animation while active
                    </label>
                    <div className="annotation-inspector-actions">
                      <button
                        type="button"
                        title="Duplicate"
                        aria-label="Duplicate annotation"
                        onClick={() => duplicateAnnotation(selected.id)}
                      >
                        <Copy size={13} /> Duplicate
                      </button>
                      <button type="button" onClick={beginMovePoint}>
                        <Focus size={13} /> Move on model
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="studio-inspector-empty">
                    <span className="studio-pin-badge" aria-hidden="true">
                      <MapPin size={18} />
                    </span>
                    <p>Select a label on the model or from the list to edit its text.</p>
                  </div>
                )}
              </aside>
            </div>

            <footer className="studio-statusbar">
              <div className="studio-statusbar-left">
                <span
                  className={`studio-status-pill${saveStatus === 'saving' ? ' is-saving' : ''}`}
                >
                  <i /> {saveLabel}
                </span>
                <span className="studio-statusbar-sep">|</span>
                <span>Private workspace</span>
              </div>
              <div className="studio-statusbar-right">
                <span>
                  {ordered.length} {ordered.length === 1 ? 'label' : 'labels'}
                </span>
                <span className="studio-statusbar-sep">|</span>
                <span>LessonCloud 3D Studio</span>
              </div>
            </footer>

            {detailsOpen && (
              <div
                className="studio-modal-backdrop"
                role="dialog"
                aria-modal="true"
                aria-label="Lesson details"
                onClick={(event) => {
                  if (event.target === event.currentTarget) setDetailsOpen(false);
                }}
              >
                <div className="studio-modal-card" data-guide-target="details">
                  <header className="studio-modal-head">
                    <h2>Lesson details</h2>
                    <button
                      type="button"
                      className="studio-ghost-icon"
                      aria-label="Close"
                      onClick={() => setDetailsOpen(false)}
                    >
                      <X size={16} />
                    </button>
                  </header>
                  <div className="studio-modal-body">
                    <label className="studio-field">
                      <span>Lesson title</span>
                      <input
                        maxLength={500}
                        value={document.scene.title}
                        onChange={(event) =>
                          commit({
                            ...document,
                            scene: { ...document.scene, title: event.target.value },
                          })
                        }
                      />
                    </label>
                    <div className="studio-modal-grid-2">
                      <label className="studio-field">
                        <span>Subject</span>
                        <input
                          maxLength={20000}
                          value={document.scene.category ?? ''}
                          placeholder="e.g. Biology"
                          onChange={(event) =>
                            commit({
                              ...document,
                              scene: { ...document.scene, category: event.target.value || null },
                            })
                          }
                        />
                      </label>
                      <label className="studio-field">
                        <span>Topic</span>
                        <input
                          maxLength={20000}
                          value={document.scene.subcategory ?? ''}
                          placeholder="e.g. Circulatory system"
                          onChange={(event) =>
                            commit({
                              ...document,
                              scene: { ...document.scene, subcategory: event.target.value || null },
                            })
                          }
                        />
                      </label>
                    </div>
                    <label className="studio-field">
                      <span>What this lesson is about</span>
                      <textarea
                        rows={3}
                        maxLength={20000}
                        value={document.scene.description ?? ''}
                        placeholder="One or two sentences for your students."
                        onChange={(event) =>
                          commit({
                            ...document,
                            scene: { ...document.scene, description: event.target.value || null },
                          })
                        }
                      />
                    </label>
                    <div className="studio-modal-grid-2">
                      <label className="studio-field">
                        <span>Your name on this lesson</span>
                        <input
                          maxLength={500}
                          value={document.author_name ?? ''}
                          placeholder="Shown to learners"
                          onChange={(event) =>
                            commit({ ...document, author_name: event.target.value || null })
                          }
                        />
                      </label>
                      <label className="studio-field">
                        <span>Viewing style</span>
                        <select
                          value={document.scene.viewer_mode ?? 'guided'}
                          onChange={(event) =>
                            commit({
                              ...document,
                              scene: {
                                ...document.scene,
                                viewer_mode: event.target.value as
                                  'cinematic' | 'guided' | 'free' | 'present',
                              },
                            })
                          }
                        >
                          <option value="guided">Guided tour</option>
                          <option value="free">Free exploration</option>
                          <option value="present">Presentation</option>
                          <option value="cinematic">Cinematic</option>
                        </select>
                      </label>
                    </div>
                    <div className="studio-modal-divider">
                      <strong>Credit for the model</strong>
                      <span>
                        Most free models ask you to credit the creator. Models from a Sketchfab .zip
                        fill this in automatically. Students see it in Play.
                      </span>
                    </div>
                    <div className="studio-modal-grid-2">
                      <label className="studio-field">
                        <span>Model name</span>
                        <input
                          value={creditDraft.modelName}
                          onChange={(event) => updateCredit('modelName', event.target.value)}
                          placeholder="Name of the 3D model"
                        />
                      </label>
                      <label className="studio-field">
                        <span>Creator</span>
                        <input
                          value={creditDraft.authorName}
                          onChange={(event) => updateCredit('authorName', event.target.value)}
                          placeholder="Model creator"
                        />
                      </label>
                      <label className="studio-field">
                        <span>Licence</span>
                        <input
                          value={creditDraft.licenseLabel}
                          onChange={(event) => updateCredit('licenseLabel', event.target.value)}
                          placeholder="e.g. CC BY 4.0"
                        />
                      </label>
                      <label className="studio-field">
                        <span>Where you got it (link)</span>
                        <input
                          type="url"
                          value={creditDraft.sourceUrl}
                          onChange={(event) => updateCredit('sourceUrl', event.target.value)}
                          placeholder="https://…"
                        />
                      </label>
                      <label className="studio-field">
                        <span>Creator profile URL</span>
                        <input
                          type="url"
                          value={creditDraft.authorUrl}
                          onChange={(event) => updateCredit('authorUrl', event.target.value)}
                          placeholder="https://…"
                        />
                      </label>
                      <label className="studio-field">
                        <span>Licence URL (optional)</span>
                        <input
                          type="url"
                          value={creditDraft.licenseUrl ?? ''}
                          onChange={(event) => updateCredit('licenseUrl', event.target.value)}
                          placeholder="https://…"
                        />
                      </label>
                    </div>
                    {creditError && (
                      <p className="studio-error-note" role="alert">
                        {creditError}
                      </p>
                    )}
                    {!creditError && document.scene.model_attribution && (
                      <p className="studio-saved-note" role="status">
                        Credit saved to this private lesson.
                      </p>
                    )}
                  </div>
                  <footer className="studio-modal-foot">
                    <button
                      type="button"
                      className="studio-btn-secondary"
                      onClick={() => {
                        setCreditError('');
                        setDetailsOpen(false);
                      }}
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      className="studio-btn-primary"
                      onClick={() => {
                        const anyFilled = Boolean(
                          creditDraft.modelName.trim() ||
                          creditDraft.authorName.trim() ||
                          creditDraft.licenseLabel.trim() ||
                          creditDraft.sourceUrl.trim(),
                        );
                        const validUrl = (url: string) => {
                          try {
                            return new URL(url).protocol === 'https:';
                          } catch {
                            return false;
                          }
                        };
                        if (anyFilled) {
                          if (
                            !creditDraft.modelName.trim() ||
                            !creditDraft.authorName.trim() ||
                            !creditDraft.licenseLabel.trim() ||
                            !validUrl(creditDraft.sourceUrl) ||
                            !validUrl(creditDraft.authorUrl) ||
                            (creditDraft.licenseUrl && !validUrl(creditDraft.licenseUrl))
                          ) {
                            setCreditError(
                              'To save model credit, fill model name, creator, licence, and valid https:// links.',
                            );
                            return;
                          }
                        }
                        setCreditError('');
                        setDetailsOpen(false);
                        notify('Lesson details saved');
                      }}
                    >
                      Save details
                    </button>
                  </footer>
                </div>
              </div>
            )}
          </>
        ) : (
          <div className="annotation-learning-grid">
            <section
              className="annotation-learning-canvas"
              aria-label="Interactive 3D model"
              data-guide-target="canvas"
            >
              <Canvas
                camera={{ position: [8, 6, 10], fov: 42 }}
                dpr={[1, 1.75]}
                gl={{ antialias: true, alpha: false }}
              >
                <color attach="background" args={['#f5f3ef']} />
                <SurfaceModel
                  scene={loaded.scene}
                  animations={loaded.animations}
                  annotation={ordered}
                  showAnnotations={annotationVisibility}
                  animationIndex={clipIndex}
                  playbackSpeed={playbackSpeed}
                  animationPaused={!learnerPlaying}
                  animationLoop={animationLoop}
                  seekRequest={seekRequest}
                  onAnimationTime={setAnimationTime}
                  onSurface={(hit) => {
                    if (learnerTab === 'practice' && currentQuestion?.question_type === 'locate')
                      answerLocation(hit);
                    else {
                      const match = ordered.find(
                        (item) => item.mesh_path?.join('/') === hit.path.join('/'),
                      );
                      if (match) selectLearnerPoint(match.id);
                    }
                  }}
                  selectedId={selectedId}
                  placing={false}
                  readOnly
                  interactiveSurface={
                    learnerTab === 'practice' && currentQuestion?.question_type === 'locate'
                  }
                  controlsRef={orbitRef}
                  ambientIntensity={document.scene.ambient_intensity ?? 1.25}
                  keyIntensity={document.scene.light_intensity ?? 3}
                  lightPosition={document.scene.light_position ?? { x: 4, y: 6, z: 5 }}
                  autoRotate={autoRotate}
                  cameraTargetKey={`${document.id}-${cameraResetTick}`}
                  pinRefs={pinRefs}
                  labelDisplayMode={labelDisplayMode}
                />
              </Canvas>
              <AnnotationPinsOverlay
                annotations={
                  practiceConcealed && currentQuestion?.question_type === 'identify'
                    ? ordered.filter((item) => item.id === currentQuestion.annotation_id)
                    : ordered
                }
                selectedId={selectedId}
                visible={
                  annotationVisibility &&
                  !(practiceConcealed && currentQuestion?.question_type === 'locate')
                }
                displayMode={practiceConcealed ? 'pins' : labelDisplayMode}
                pinRefs={pinRefs}
                onSelect={practiceConcealed ? () => undefined : selectLearnerPoint}
                concealNames={practiceConcealed}
              />
            </section>
            <aside className="annotation-learning-panel">
              {learnerTab === 'explore' ? (
                <>
                  {document.scene.description && (
                    <p className="annotation-learning-summary">{document.scene.description}</p>
                  )}
                  <div className="annotation-learning-progress">
                    <span>GUIDED EXPLORATION</span>
                    <strong>
                      {ordered.length ? activeStep + 1 : 0}
                      <small> / {ordered.length}</small>
                    </strong>
                  </div>
                  {ordered.length ? (
                    <>
                      <div className="annotation-learning-copy">
                        <span>
                          STEP {activeStep + 1} OF {ordered.length}
                        </span>
                        <h2>
                          {document.translations.find(
                            (item) =>
                              item.annotation_id === ordered[activeStep]?.id &&
                              item.language_code === document.scene.default_language,
                          )?.title || ordered[activeStep]?.label}
                        </h2>
                        <p>
                          {document.translations.find(
                            (item) =>
                              item.annotation_id === ordered[activeStep]?.id &&
                              item.language_code === document.scene.default_language,
                          )?.body || 'Select this point on the model to explore it.'}
                        </p>
                        {(() => {
                          const ask = document.translations.find(
                            (item) =>
                              item.annotation_id === ordered[activeStep]?.id &&
                              item.language_code === document.scene.default_language,
                          )?.ask;
                          return ask ? (
                            <p className="studio-ask-class">
                              <strong>Ask the class</strong> {ask}
                            </p>
                          ) : null;
                        })()}
                      </div>
                      <div className="annotation-learning-controls">
                        <div className="studio-learn-nav-row">
                          <button
                            type="button"
                            className="annotation-secondary-button"
                            disabled={!activeStep}
                            onClick={() => goToStep(activeStep - 1)}
                          >
                            <ChevronLeft size={15} /> Previous
                          </button>
                          <button
                            type="button"
                            className="annotation-primary-button"
                            onClick={() =>
                              goToStep(activeStep === ordered.length - 1 ? 0 : activeStep + 1)
                            }
                          >
                            {activeStep === ordered.length - 1 ? 'Review again' : 'Next point'}{' '}
                            <ChevronRight size={15} />
                          </button>
                        </div>
                        <button
                          type="button"
                          className="studio-start-over-link"
                          onClick={() => goToStep(0)}
                        >
                          <RotateCcw size={12} /> Start over
                        </button>
                      </div>
                    </>
                  ) : (
                    <div className="annotation-inspector-empty">
                      <h2>Explore this 3D model</h2>
                      <p>There are no guided points yet. Rotate the model to explore it.</p>
                    </div>
                  )}
                  {!!loaded.animations.length && (
                    <label className="studio-field">
                      <span>MODEL ANIMATION</span>
                      <select
                        value={clipIndex}
                        onChange={(event) => setClipIndex(Number(event.target.value))}
                      >
                        <option value={-1}>Paused</option>
                        {loaded.animations.map((clip, index) => (
                          <option key={index} value={index}>
                            {animationNames[String(index)] ??
                              (clip.name || `Animation ${index + 1}`)}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}
                </>
              ) : (
                <>
                  <div className="annotation-learning-progress">
                    <span>QUICK PRACTICE</span>
                    <strong>
                      {document.quizQuestions.length ? quizQuestion + 1 : 0}
                      <small> / {document.quizQuestions.length}</small>
                    </strong>
                  </div>
                  {quizFinished ? (
                    <div className="annotation-quiz-finish" role="status">
                      <span>QUIZ COMPLETE</span>
                      <h2>You finished the practice</h2>
                      <p>
                        You got {quizCorrectCount} of {document.quizQuestions.length} correct.
                      </p>
                      <button
                        type="button"
                        className="annotation-primary-button"
                        onClick={() => {
                          setQuizQuestion(0);
                          setQuizCorrectCount(0);
                          setQuizFinished(false);
                          setQuizScore(null);
                          setQuizSelection('');
                        }}
                      >
                        Retake quiz <RotateCcw size={14} />
                      </button>
                    </div>
                  ) : currentQuestion ? (
                    <>
                      <div className="annotation-learning-copy">
                        <span>
                          {currentQuestion.question_type === 'locate'
                            ? 'LOCATE THE PART'
                            : 'IDENTIFY THE PART'}
                        </span>
                        <h2>
                          {currentQuestion.question_type === 'locate'
                            ? 'Find this part on the model'
                            : 'Which part is highlighted?'}
                        </h2>
                        <p>
                          {currentQuestion.question_type === 'locate'
                            ? `${
                                document.translations.find(
                                  (item) =>
                                    item.annotation_id === currentQuestion.annotation_id &&
                                    item.language_code === document.scene.default_language,
                                )?.title ||
                                document.annotations.find(
                                  (item) => item.id === currentQuestion.annotation_id,
                                )?.label
                              } · Select a surface on the model to answer.`
                            : 'Look at the marked point on the model, then choose its name.'}
                        </p>
                      </div>
                      {currentQuestion.question_type === 'identify' && (
                        <div className="annotation-quiz-options">
                          {options.map((option) => (
                            <button
                              type="button"
                              key={option.id}
                              aria-pressed={quizSelection === option.id}
                              className={quizSelection === option.id ? 'is-selected' : ''}
                              onClick={() => {
                                setQuizSelection(option.id);
                                setQuizScore(null);
                              }}
                            >
                              <span>{String.fromCharCode(65 + options.indexOf(option))}</span>
                              {option.label}
                            </button>
                          ))}
                        </div>
                      )}
                      {quizScore && (
                        <p
                          className={`annotation-quiz-feedback${quizScore.correct ? ' is-correct' : ''}`}
                          role="status"
                        >
                          {quizScore.correct
                            ? 'That’s right. Nice work.'
                            : `Not quite. The correct point is ${quizScore.answer}.`}
                        </p>
                      )}
                      <div className="annotation-learning-controls">
                        <button
                          type="button"
                          className="annotation-secondary-button"
                          onClick={() => {
                            setQuizSelection('');
                            setQuizScore(null);
                            setQuizQuestion(0);
                            setQuizCorrectCount(0);
                            setQuizFinished(false);
                          }}
                        >
                          <RotateCcw size={14} /> Start over
                        </button>
                        <button
                          type="button"
                          className="annotation-primary-button"
                          disabled={
                            currentQuestion.question_type === 'identify'
                              ? !quizSelection
                              : !quizScore
                          }
                          onClick={() => {
                            if (!quizScore) {
                              if (currentQuestion.question_type === 'identify') answerQuiz();
                            } else {
                              if (quizQuestion === document.quizQuestions.length - 1)
                                setQuizFinished(true);
                              else setQuizQuestion(quizQuestion + 1);
                              setQuizSelection('');
                              setQuizScore(null);
                            }
                          }}
                        >
                          {quizScore
                            ? 'Next question'
                            : currentQuestion.question_type === 'locate'
                              ? 'Tap a model surface'
                              : 'Check answer'}{' '}
                          <ChevronRight size={15} />
                        </button>
                      </div>
                    </>
                  ) : (
                    <div className="annotation-inspector-empty">
                      <h2>Practice is ready when you are</h2>
                      <p>Your teacher has not added practice points to this model.</p>
                    </div>
                  )}
                </>
              )}
            </aside>
          </div>
        )
      ) : null}
    </div>
  );
}
