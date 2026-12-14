'use client';

import { Canvas, useFrame } from '@react-three/fiber';
import { Bounds, Html, OrbitControls } from '@react-three/drei';
import {
  ArrowDown,
  ArrowUp,
  Check,
  ChevronLeft,
  ChevronRight,
  Camera,
  CircleHelp,
  Copy,
  Download,
  Eye,
  Focus,
  Lightbulb,
  Maximize2,
  MousePointer2,
  Move3D,
  Plus,
  Pause,
  Play,
  RotateCcw,
  RotateCw,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { annotationStudioDocumentSchema, type AnnotationStudioDocument } from '@void-space/types';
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
  seekTime = 0,
  onAnimationTime,
  showAnnotations = true,
  onSurface,
  onMarker,
  selectedId,
  placing,
  readOnly,
  interactiveSurface = false,
  controlsRef,
  ambientIntensity,
  keyIntensity,
  lightPosition = { x: 4, y: 6, z: 5 },
  autoRotate = false,
}: {
  scene: THREE.Object3D;
  animations: THREE.AnimationClip[];
  annotation: Annotation[];
  animationIndex: number;
  playbackSpeed?: number;
  animationPaused?: boolean;
  animationLoop?: boolean;
  seekTime?: number;
  onAnimationTime?: (time: number) => void;
  showAnnotations?: boolean;
  onSurface: (hit: SurfaceHit) => void;
  onMarker: (id: string) => void;
  selectedId: string;
  placing: boolean;
  readOnly: boolean;
  interactiveSurface?: boolean;
  controlsRef?: React.RefObject<any>;
  ambientIntensity: number;
  keyIntensity: number;
  lightPosition?: { x: number; y: number; z: number };
  autoRotate?: boolean;
}) {
  const mixer = useMemo(() => new THREE.AnimationMixer(scene), [scene]);
  const effect = selectedId ? annotation.find((item) => item.id === selectedId) : undefined;
  const sceneCenter = useMemo(
    () => new THREE.Box3().setFromObject(scene).getCenter(new THREE.Vector3()),
    [scene],
  );
  const seekRef = useRef(seekTime);
  const lastTimeReport = useRef(0);
  const activeAnimation = animationPaused
    ? -1
    : effect && (effect.trigger_animation_index ?? -1) >= 0
      ? effect.trigger_animation_index!
      : animationIndex;
  useEffect(() => {
    mixer.stopAllAction();
    if (activeAnimation >= 0 && animations[activeAnimation]) {
      const action = mixer.clipAction(animations[activeAnimation]).reset();
      if ((effect && !effect.loop_animation) || (!effect && !animationLoop))
        action.setLoop(THREE.LoopOnce, 1).clampWhenFinished = true;
      action.play();
    }
    return () => {
      mixer.stopAllAction();
    };
  }, [activeAnimation, animations, effect?.id, effect?.loop_animation, animationLoop, mixer]);
  useFrame((_, delta) => {
    mixer.timeScale = playbackSpeed;
    if (seekRef.current !== seekTime) {
      seekRef.current = seekTime;
      mixer.setTime(seekTime);
    }
    mixer.update(Math.min(delta, 0.1));
    if (onAnimationTime && _.clock.elapsedTime - lastTimeReport.current > 0.2) {
      lastTimeReport.current = _.clock.elapsedTime;
      onAnimationTime(mixer.time);
    }
  });
  const effectObject = effect ? findByPath(scene, effect.mesh_path) : null;
  const baseScales = useRef(new Map<THREE.Object3D, THREE.Vector3>());
  const basePositions = useRef(new Map<THREE.Object3D, THREE.Vector3>());
  useEffect(() => {
    const materials: THREE.Material[] = [];
    scene.traverse((node) => {
      if (!(node instanceof THREE.Mesh)) return;
      baseScales.current.set(node, node.scale.clone());
      basePositions.current.set(node, node.position.clone());
      const original = Array.isArray(node.material) ? node.material : [node.material];
      const cloned = original.map((material) => {
        const copy = material.clone();
        if (copy instanceof THREE.MeshStandardMaterial || copy instanceof THREE.MeshPhongMaterial)
          copy.userData.annotationStudioOriginalColor = copy.color.clone();
        materials.push(copy);
        return copy;
      });
      node.material = Array.isArray(node.material) ? cloned : cloned[0]!;
    });
    return () => materials.forEach((material) => material.dispose());
  }, [scene]);
  useFrame(({ clock }) => {
    scene.traverse((node) => {
      const base = baseScales.current.get(node);
      if (!base) return;
      const isEffectTarget = !!effectObject && node.uuid === effectObject.uuid;
      const pulse = effect?.visual_effect === 'pulse' && isEffectTarget;
      node.scale.copy(base).multiplyScalar(pulse ? 1 + Math.sin(clock.elapsedTime * 4) * 0.055 : 1);
      const basePosition = basePositions.current.get(node);
      if (basePosition) {
        node.position.copy(basePosition);
        if (effect?.visual_effect === 'explode' && node instanceof THREE.Mesh && isEffectTarget) {
          const world = node.getWorldPosition(new THREE.Vector3());
          const direction = world.clone().sub(sceneCenter).normalize();
          const parent = node.parent;
          if (parent) {
            const localOffset = parent.worldToLocal(world.add(direction.multiplyScalar(0.85)));
            node.position.copy(localOffset);
          } else node.position.add(direction.multiplyScalar(0.85));
        }
      }
      if (!(node instanceof THREE.Mesh)) return;
      const materials = Array.isArray(node.material) ? node.material : [node.material];
      const ghost =
        effect?.visual_effect === 'xray' ||
        ((effect?.visual_effect === 'isolate' || effect?.visual_effect === 'explode') &&
          !isEffectTarget);
      materials.forEach((material) => {
        if (
          material instanceof THREE.MeshStandardMaterial ||
          material instanceof THREE.MeshPhongMaterial
        ) {
          material.transparent = ghost;
          material.opacity = ghost ? (effect?.visual_effect === 'xray' ? 0.28 : 0.18) : 1;
          material.depthWrite = !ghost;
          const originalColor = material.userData.annotationStudioOriginalColor as
            THREE.Color | undefined;
          if (effect?.visual_effect === 'isolate' && !isEffectTarget) material.color.set('#b7b1a7');
          else if (originalColor) material.color.copy(originalColor);
        }
      });
    });
  });
  const handleSurface = (event: {
    stopPropagation: () => void;
    point: THREE.Vector3;
    face?: THREE.Face | null;
    object: THREE.Object3D;
  }) => {
    if (readOnly && !placing && !interactiveSurface) return;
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
      <Bounds fit clip observe margin={1.25}>
        <primitive object={scene} onClick={handleSurface} />
        {showAnnotations &&
          annotation.map((item, index) => (
            <AnnotationPin
              key={item.id}
              scene={scene}
              item={item}
              index={index}
              selected={selectedId === item.id}
              onSelect={onMarker}
            />
          ))}
      </Bounds>
      <OrbitControls
        ref={controlsRef}
        makeDefault
        enableDamping
        dampingFactor={0.08}
        autoRotate={autoRotate}
        autoRotateSpeed={0.65}
      />
      {placing && (
        <Html position={[0, 0, 0]} center distanceFactor={16}>
          <span className="annotation-place-cursor">
            <MousePointer2 size={14} /> Click a model surface to place this point
          </span>
        </Html>
      )}
    </>
  );
}

function AnnotationPin({
  scene,
  item,
  index,
  selected,
  onSelect,
}: {
  scene: THREE.Object3D;
  item: Annotation;
  index: number;
  selected: boolean;
  onSelect: (id: string) => void;
}) {
  const group = useRef<THREE.Group>(null);
  const anchor = useMemo(
    () =>
      item.mesh_local_position && item.mesh_path?.length ? findByPath(scene, item.mesh_path) : null,
    [item.mesh_local_position, item.mesh_path, scene],
  );
  useFrame(() => {
    if (!group.current) return;
    const position = new THREE.Vector3(item.position.x, item.position.y, item.position.z);
    if (anchor && item.mesh_local_position) {
      anchor.updateWorldMatrix(true, false);
      position.set(
        item.mesh_local_position.x,
        item.mesh_local_position.y,
        item.mesh_local_position.z,
      );
      anchor.localToWorld(position);
    }
    group.current.position.copy(position);
  });
  const color = item.color ?? annotationColors[index % annotationColors.length]!;
  return (
    <group ref={group}>
      <Html position={[0, 0, 0]} distanceFactor={8} zIndexRange={[20, 0]}>
        <button
          type="button"
          className={`annotation-marker${selected ? ' is-selected' : ''}`}
          style={{ borderColor: color, '--annotation-marker-color': color } as React.CSSProperties}
          aria-label={`Annotation: ${item.label}`}
          onPointerDown={(event) => event.stopPropagation()}
          onClick={(event) => {
            event.stopPropagation();
            onSelect(item.id);
          }}
        >
          <span>{index + 1}</span>
          {item.label}
        </button>
      </Html>
    </group>
  );
}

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
    'labels' | 'guide' | 'practice' | 'camera' | 'lighting' | 'animation' | 'details'
  >('labels');
  const [guideVisible, setGuideVisible] = useState(true);
  const [guideSkipped, setGuideSkipped] = useState<string[]>([]);
  const [lightingSaved, setLightingSaved] = useState(false);
  const [tourViewedModel, setTourViewedModel] = useState(false);
  const [previewMode, setPreviewMode] = useState(false);
  const [previewed, setPreviewed] = useState(false);
  const [downloadedCopy, setDownloadedCopy] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [placing, setPlacing] = useState(false);
  const [placingNew, setPlacingNew] = useState(false);
  const [newPointPinMode, setNewPointPinMode] = useState<'mesh' | 'world'>('mesh');
  const [learnerTab, setLearnerTab] = useState<'explore' | 'practice'>('explore');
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
  const [animationLoop, setAnimationLoop] = useState(true);
  const [animationNames, setAnimationNames] = useState<Record<string, string>>(
    initial?.scene.animation_names ?? {},
  );
  const [animationRename, setAnimationRename] = useState<number | null>(null);
  const [annotationVisibility, setAnnotationVisibility] = useState(true);
  const [autoRotate, setAutoRotate] = useState((initial?.scene.idle_rotate_seconds ?? 0) > 0);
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
  const orbitRef = useRef<any>(null);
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

  useEffect(() => {
    if (!document || !orbitRef.current) return;
    const { default_view_azimuth_deg: azimuth, default_view_polar_deg: polar } = document.scene;
    if (azimuth == null || polar == null) return;
    const controls = orbitRef.current;
    const offset = controls.object.position.clone().sub(controls.target);
    const spherical = new THREE.Spherical(
      offset.length(),
      THREE.MathUtils.degToRad(polar),
      THREE.MathUtils.degToRad(azimuth),
    );
    controls.object.position
      .copy(controls.target)
      .add(new THREE.Vector3().setFromSpherical(spherical));
    controls.update();
  }, [document?.scene.default_view_azimuth_deg, document?.scene.default_view_polar_deg, loaded]);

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
        pendingChange.current = { document: updated, model: modelBlob, newModel };
        if (saveTimer.current) clearTimeout(saveTimer.current);
        saveTimer.current = setTimeout(() => {
          const pending = pendingChange.current;
          pendingChange.current = null;
          saveTimer.current = null;
          if (pending) callback.current?.(pending.document, pending.model, pending.newModel);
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
  ) {
    if (!document) return;
    const now = new Date().toISOString();
    const translations = [...document.translations];
    if (titleText !== undefined || bodyText !== undefined) {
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
          created_at: now,
          updated_at: now,
        });
      else
        translations[index] = {
          ...translations[index]!,
          ...(titleText !== undefined ? { title: titleText } : {}),
          ...(bodyText !== undefined ? { body: bodyText } : {}),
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
    commit({
      ...document,
      scene: {
        ...document.scene,
        default_view_azimuth_deg: THREE.MathUtils.radToDeg(Math.atan2(offset.x, offset.z)),
        default_view_polar_deg: THREE.MathUtils.radToDeg(
          Math.acos(THREE.MathUtils.clamp(offset.y / offset.length(), -1, 1)),
        ),
      },
    });
  }

  function capturePreview() {
    if (!document || !rendererRef.current) return;
    try {
      if (renderSceneRef.current && renderCameraRef.current)
        rendererRef.current.render(renderSceneRef.current, renderCameraRef.current);
      const thumbnail = rendererRef.current.domElement.toDataURL('image/jpeg', 0.82);
      commit({ ...document, thumbnail });
    } catch {
      setError('Could not capture the preview. Try again after the model finishes rendering.');
    }
  }

  function answerQuiz() {
    if (!document || !quizSelection) return;
    const question = document.quizQuestions[quizQuestion];
    if (!question) return;
    const expected = document.annotations.find((item) => item.id === question.annotation_id);
    setQuizScore({
      correct: quizSelection === expected?.id,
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
  function showGuideStep(step: AnnotationGuideStep) {
    if (step.tab) setActiveTab(step.tab);
    if (step.key === 'play') {
      setPreviewed(true);
      setPreviewMode(true);
      setLearnerTab('explore');
    }
    if (step.key === 'download') void downloadLessonFile();
    window.setTimeout(
      () => {
        const target = window.document.querySelector<HTMLElement>(
          `[data-guide-target="${step.target}"]`,
        );
        target?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
        target?.focus({ preventScroll: true });
        target?.classList.add('is-guide-highlight');
        window.setTimeout(() => target?.classList.remove('is-guide-highlight'), 2400);
      },
      step.tab ? 100 : 0,
    );
  }
  const options = currentQuestion
    ? [currentQuestion.annotation_id, ...currentQuestion.distractor_ids]
        .map((id) => document?.annotations.find((item) => item.id === id))
        .filter((item): item is Annotation => !!item)
    : [];
  const selectedAnnotation = selected
    ? document?.annotations.find((item) => item.id === selected.id)
    : undefined;
  const learningMode = mode === 'play' || previewMode;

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
        ? `${currentQuestion?.question_type === 'locate' ? 'Find this part on the model' : 'Select the part named below'}. ${document?.translations.find((item) => item.annotation_id === currentQuestion?.annotation_id && item.language_code === document.scene.default_language)?.title ?? ''}`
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
    if (!learningMode) return;
    const handleKeys = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        if (previewMode) setPreviewMode(false);
        else onClose?.();
        return;
      }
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
  }, [learningMode, previewMode, learnerTab, activeStep, ordered]);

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
      {!learningMode ? (
        <header className="annotation-native-toolbar">
          <div className="annotation-native-title">
            <span className="annotation-native-mark">
              <Move3D size={16} />
            </span>
            <div>
              <strong>{document?.scene.title ?? title}</strong>
              <span>3D lesson studio · private draft</span>
            </div>
          </div>
          <div className="annotation-native-actions">
            <button
              type="button"
              className="annotation-toolbar-button"
              title="Undo"
              aria-label="Undo annotation change"
              disabled={!undoState}
              onClick={undo}
            >
              <RotateCcw size={15} />
            </button>
            <button
              type="button"
              className="annotation-toolbar-button"
              title="Redo"
              aria-label="Redo annotation change"
              disabled={!redoState}
              onClick={redoChange}
            >
              <RotateCw size={15} />
            </button>
            <span className="annotation-native-private">
              <Check size={13} /> Private draft
            </span>
            <button
              type="button"
              className="annotation-secondary-button"
              data-guide-target="play"
              onClick={() => {
                setPreviewed(true);
                setPreviewMode(true);
                setLearnerTab('explore');
              }}
            >
              <Eye size={14} /> Preview lesson
            </button>
            <button
              type="button"
              className="annotation-toolbar-button"
              aria-label={isFullscreen ? 'Exit full screen' : 'Full screen'}
              title={isFullscreen ? 'Exit full screen' : 'Full screen'}
              onClick={() => void toggleFullscreen()}
            >
              <Maximize2 size={15} />
            </button>
            <button
              type="button"
              className="annotation-toolbar-button"
              title="Download lesson file"
              aria-label="Download lesson file"
              data-guide-target="download"
              disabled={!modelBlob || !document}
              onClick={() => void downloadLessonFile()}
            >
              <Download size={15} />
            </button>
            <button
              type="button"
              className="annotation-toolbar-button"
              title="Open lesson file"
              aria-label="Open lesson file"
              onClick={() => packageInput.current?.click()}
            >
              <Upload size={15} />
            </button>
            {onClose && (
              <button type="button" className="annotation-done-button" onClick={closeStudio}>
                Done <Check size={14} />
              </button>
            )}
          </div>
        </header>
      ) : (
        <header className="annotation-learning-toolbar">
          <div>
            <span className="annotation-native-mark">
              <Move3D size={16} />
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
              <Eye size={15} /> Explore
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
                <CircleHelp size={15} /> Practice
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
              <select
                aria-label="Animation speed"
                value={playbackSpeed}
                onChange={(event) => setPlaybackSpeed(Number(event.target.value))}
              >
                <option value={0.25}>0.25×</option>
                <option value={0.5}>0.5×</option>
                <option value={1}>1×</option>
              </select>
            </div>
          )}
          <div className="annotation-learner-tools">
            <button
              type="button"
              className="annotation-toolbar-button"
              aria-label={annotationVisibility ? 'Hide teaching points' : 'Show teaching points'}
              aria-pressed={annotationVisibility}
              onClick={() => setAnnotationVisibility((value) => !value)}
            >
              <Eye size={14} />
            </button>
            {speechAvailable && (
              <button
                type="button"
                className="annotation-toolbar-button"
                aria-label={readAloud ? 'Stop narration' : 'Read this point aloud'}
                aria-pressed={readAloud}
                onClick={toggleReadAloud}
              >
                {readAloud ? <Pause size={14} /> : <Play size={14} />}
              </button>
            )}
            {(loaded?.animations.length ?? 0) > 0 && (
              <button
                type="button"
                className="annotation-toolbar-button"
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
              Back to editing
            </button>
          )}
          <button
            type="button"
            className="annotation-toolbar-button"
            aria-label={isFullscreen ? 'Exit full screen' : 'Full screen'}
            title={isFullscreen ? 'Exit full screen' : 'Full screen'}
            onClick={() => void toggleFullscreen()}
          >
            <Maximize2 size={15} />
          </button>
          {onClose && (
            <button
              type="button"
              className="annotation-toolbar-button"
              aria-label="Close 3D lesson"
              onClick={closeStudio}
            >
              <X size={16} />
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
        <div className="annotation-import-state">
          <div className="annotation-import-icon">
            <Upload size={24} />
          </div>
          <h2>Choose a 3D model</h2>
          <p>
            Open a model to place labels on its surfaces, write explanations and build hands-on
            practice.
          </p>
          <button
            type="button"
            className="annotation-primary-button"
            onClick={() => fileRef.current?.click()}
          >
            <Upload size={16} /> Choose model file
          </button>
          <span>
            GLB, GLTF + files, OBJ + MTL, STL, PLY, FBX, DAE, 3MF or Sketchfab ZIP · up to 50 MB
          </span>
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
          <div className="annotation-practice-models">
            <div>
              <strong>Or start with a practice model</strong>
              <span>Ready-made 3D examples to explore and annotate</span>
            </div>
            <div className="annotation-practice-model-grid">
              {practiceModels.map((model) => (
                <button key={model.id} type="button" onClick={() => void startPracticeModel(model)}>
                  <strong>{model.title}</strong>
                  <span>
                    {model.subject} · {model.note}
                  </span>
                </button>
              ))}
            </div>
          </div>
        </div>
      ) : loaded && document ? (
        !learningMode ? (
          <div className="annotation-editor-grid">
            <aside className="annotation-editor-sidebar" aria-label="Annotation tools">
              <nav className="annotation-tool-tabs" aria-label="Editor panels">
                {(
                  [
                    ['labels', 'Labels'],
                    ['guide', 'Guide'],
                    ['practice', 'Quiz'],
                    ['camera', 'Camera'],
                    ['lighting', 'Lighting'],
                    ['animation', 'Animation'],
                    ['details', 'Details'],
                  ] as const
                ).map(([id, label]) => (
                  <button
                    type="button"
                    key={id}
                    aria-pressed={activeTab === id}
                    onClick={() => setActiveTab(id)}
                  >
                    {label}
                  </button>
                ))}
              </nav>
              {activeTab === 'labels' && (
                <>
                  <div className="annotation-list-heading">
                    <div>
                      <strong>Teaching points</strong>
                      <span>{ordered.length} on this model · drag arrows to order</span>
                    </div>
                    <button
                      data-guide-target="add-label"
                      type="button"
                      className="annotation-icon-button"
                      aria-label="Add teaching point"
                      onClick={beginAddPoint}
                    >
                      <Plus size={17} />
                    </button>
                  </div>
                  <label className="annotation-field annotation-default-pin">
                    <span>New point attachment</span>
                    <select
                      value={newPointPinMode}
                      onChange={(event) =>
                        setNewPointPinMode(event.target.value as 'mesh' | 'world')
                      }
                    >
                      <option value="mesh">Attach to model part</option>
                      <option value="world">Free-standing pin</option>
                    </select>
                  </label>
                  <ol className="annotation-point-list">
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
                            style={{
                              color:
                                item.color ?? annotationColors[index % annotationColors.length],
                            }}
                          >
                            {index + 1}
                          </span>
                          <span>{item.label || `Point ${index + 1}`}</span>
                        </button>
                        <div>
                          <button
                            type="button"
                            aria-label={`Move ${item.label} up`}
                            disabled={index === 0}
                            onClick={() => reorder(item.id, -1)}
                          >
                            <ArrowUp size={13} />
                          </button>
                          <button
                            type="button"
                            aria-label={`Move ${item.label} down`}
                            disabled={index === ordered.length - 1}
                            onClick={() => reorder(item.id, 1)}
                          >
                            <ArrowDown size={13} />
                          </button>
                        </div>
                      </li>
                    ))}
                  </ol>
                  {!ordered.length && (
                    <p className="annotation-empty-hint">
                      Add a point, then click the model surface you want to teach.
                    </p>
                  )}
                </>
              )}
              {activeTab === 'guide' &&
                (guideVisible ? (
                  <AnnotationStudioGuide
                    steps={guideSteps}
                    skippedKeys={guideSkipped}
                    onShow={showGuideStep}
                    onSkip={(step) => setGuideSkipped((keys) => [...new Set([...keys, step.key])])}
                    onHide={() => setGuideVisible(false)}
                  />
                ) : (
                  <button
                    type="button"
                    className="annotation-secondary-button"
                    onClick={() => setGuideVisible(true)}
                  >
                    Show lesson guide
                  </button>
                ))}
              {activeTab === 'practice' && (
                <section className="annotation-panel-copy" data-guide-target="tab-quiz">
                  <h3>Quiz and practice</h3>
                  <p>
                    Choose what learners should identify or find. Questions follow the teaching
                    point order; use arrows to set a custom sequence.
                  </p>
                  {document.quiz ? (
                    <label className="annotation-field">
                      <span>Quiz title</span>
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
                  ) : (
                    <button
                      type="button"
                      className="annotation-primary-button"
                      onClick={createQuiz}
                      disabled={!ordered.length}
                    >
                      Create quiz
                    </button>
                  )}
                  <div className="annotation-quiz-admin-heading">
                    <strong>{document.quizQuestions.length} questions</strong>
                    <button
                      type="button"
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
                        <li key={question.id}>
                          <span>{index + 1}</span>
                          <strong>{point?.label ?? 'Missing point'}</strong>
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
                          <button
                            type="button"
                            aria-label={`Move question ${index + 1} up`}
                            disabled={!index}
                            onClick={() => reorderQuiz(question.id, -1)}
                          >
                            <ArrowUp size={13} />
                          </button>
                          <button
                            type="button"
                            aria-label={`Move question ${index + 1} down`}
                            disabled={index === document.quizQuestions.length - 1}
                            onClick={() => reorderQuiz(question.id, 1)}
                          >
                            <ArrowDown size={13} />
                          </button>
                          <button
                            type="button"
                            aria-label={`Remove question for ${point?.label}`}
                            onClick={() => toggleQuestion(question!.annotation_id, false)}
                          >
                            <Trash2 size={13} />
                          </button>
                        </li>
                      );
                    })}
                  </ol>
                  <h4>Available teaching points</h4>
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
                              onChange={(event) => toggleQuestion(item.id, event.target.checked)}
                            />
                            <span>{item.label}</span>
                          </label>
                          {!q && (
                            <button type="button" onClick={() => toggleQuestion(item.id, true)}>
                              Add
                            </button>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                  {ordered.length < 2 && (
                    <p className="annotation-empty-hint">
                      Identify questions need at least two teaching points so learners have answer
                      choices. Locate questions can work with one.
                    </p>
                  )}
                </section>
              )}
              {activeTab === 'camera' && (
                <section className="annotation-panel-copy" data-guide-target="set-view">
                  <h3>Opening camera</h3>
                  <p>
                    Frame the model exactly how learners should first see it. Rotate, pan, and zoom
                    in the canvas, then save.
                  </p>
                  <div className="annotation-setting-card">
                    <strong>Saved opening view</strong>
                    <span>
                      {document.scene.default_view_azimuth_deg == null
                        ? 'No saved view yet'
                        : `Azimuth ${Math.round(document.scene.default_view_azimuth_deg)}° · Elevation ${Math.round(90 - (document.scene.default_view_polar_deg ?? 90))}°`}
                    </span>
                  </div>
                  <button
                    type="button"
                    className="annotation-primary-button"
                    onClick={saveOpeningView}
                  >
                    <Focus size={14} /> Set opening view
                  </button>
                  <button
                    type="button"
                    className="annotation-secondary-button"
                    onClick={() => {
                      orbitRef.current?.reset?.();
                    }}
                  >
                    <RotateCcw size={14} /> Reset camera
                  </button>
                  <button
                    type="button"
                    className="annotation-secondary-button"
                    onClick={capturePreview}
                  >
                    <Camera size={14} /> Capture lesson thumbnail
                  </button>
                  {document.thumbnail && (
                    <img
                      className="annotation-scene-preview"
                      src={document.thumbnail}
                      alt="Captured lesson thumbnail"
                    />
                  )}
                </section>
              )}
              {activeTab === 'lighting' && (
                <section className="annotation-panel-copy">
                  <h3>Scene lighting</h3>
                  <p>
                    Adjust the key light until important details read clearly, then save the
                    lighting setup.
                  </p>
                  {(['x', 'y', 'z'] as const).map((axis) => (
                    <label className="annotation-field" key={axis}>
                      <span>
                        Key light {axis.toUpperCase()} ·{' '}
                        {document.scene.light_position?.[axis] ?? { x: 4, y: 6, z: 5 }[axis]}
                      </span>
                      <input
                        type="range"
                        min="-12"
                        max="12"
                        step="0.5"
                        value={document.scene.light_position?.[axis] ?? { x: 4, y: 6, z: 5 }[axis]}
                        onChange={(event) => {
                          const position = document.scene.light_position ?? { x: 4, y: 6, z: 5 };
                          commit({
                            ...document,
                            scene: {
                              ...document.scene,
                              light_position: { ...position, [axis]: Number(event.target.value) },
                            },
                          });
                          setLightingSaved(false);
                        }}
                      />
                    </label>
                  ))}
                  <label className="annotation-field">
                    <span>Key intensity · {(document.scene.light_intensity ?? 3).toFixed(1)}</span>
                    <input
                      type="range"
                      min="0"
                      max="8"
                      step="0.1"
                      value={document.scene.light_intensity ?? 3}
                      onChange={(event) => {
                        commit({
                          ...document,
                          scene: { ...document.scene, light_intensity: Number(event.target.value) },
                        });
                        setLightingSaved(false);
                      }}
                    />
                  </label>
                  <label className="annotation-field">
                    <span>
                      Ambient fill · {(document.scene.ambient_intensity ?? 1.25).toFixed(1)}
                    </span>
                    <input
                      type="range"
                      min="0"
                      max="4"
                      step="0.1"
                      value={document.scene.ambient_intensity ?? 1.25}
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
                    className="annotation-primary-button"
                    onClick={() => {
                      commit(document);
                      setLightingSaved(true);
                    }}
                  >
                    Save lighting
                  </button>
                  {lightingSaved && <p role="status">Lighting saved with this lesson.</p>}
                </section>
              )}
              {activeTab === 'animation' && (
                <section className="annotation-panel-copy" data-guide-target="animation">
                  <h3>Model animation</h3>
                  <p>
                    Preview each model clip, rename it for learners, and choose how the lesson
                    opens.
                  </p>
                  {loaded.animations.length ? (
                    loaded.animations.map((clip, index) => {
                      const name =
                        animationNames[String(index)] ?? clip.name ?? `Animation ${index + 1}`;
                      return (
                        <article
                          className="annotation-animation-card"
                          key={`${clip.name}-${index}`}
                        >
                          <header>
                            <strong>
                              {animationRename === index ? (
                                <input
                                  autoFocus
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
                                      scene: { ...document.scene, animation_names: animationNames },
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
                                  onClick={() => setAnimationRename(index)}
                                  title="Rename animation"
                                >
                                  {name} <small>Rename</small>
                                </button>
                              )}
                            </strong>
                            <button
                              type="button"
                              aria-label="Set as opening animation"
                              aria-pressed={document.scene.default_animation_index === index}
                              onClick={() =>
                                commit({
                                  ...document,
                                  scene: { ...document.scene, default_animation_index: index },
                                })
                              }
                            >
                              ★
                            </button>
                          </header>
                          <span>{clip.duration.toFixed(1)} seconds</span>
                          <div className="annotation-animation-transport">
                            <button
                              type="button"
                              aria-label="Reset animation"
                              onClick={() => {
                                setClipIndex(-1);
                                setAnimationTime(0);
                                window.setTimeout(() => setClipIndex(index), 20);
                              }}
                            >
                              <RotateCcw size={13} />
                            </button>
                            <button
                              type="button"
                              aria-label="Play animation"
                              onClick={() => setClipIndex(index)}
                            >
                              <Play size={13} />
                            </button>
                            <button
                              type="button"
                              aria-label="Step animation back 0.1 seconds"
                              onClick={() => setAnimationTime((value) => Math.max(0, value - 0.1))}
                            >
                              −0.1s
                            </button>
                            <button
                              type="button"
                              aria-label="Pause animation"
                              onClick={() => setClipIndex(-1)}
                            >
                              <Pause size={13} />
                            </button>
                            <button
                              type="button"
                              aria-label="Step animation forward 0.1 seconds"
                              onClick={() =>
                                setAnimationTime((value) => Math.min(clip.duration, value + 0.1))
                              }
                            >
                              +0.1s
                            </button>
                            <button
                              type="button"
                              aria-label="Jump to animation end"
                              onClick={() => setAnimationTime(clip.duration)}
                            >
                              End
                            </button>
                            <button
                              type="button"
                              aria-label="Loop animation"
                              aria-pressed={animationLoop}
                              onClick={() => setAnimationLoop((value) => !value)}
                            >
                              Loop {animationLoop ? 'on' : 'off'}
                            </button>
                          </div>
                          <input
                            aria-label="Animation position"
                            type="range"
                            min="0"
                            max={clip.duration || 1}
                            step="0.01"
                            value={Math.min(animationTime, clip.duration)}
                            onChange={(event) => setAnimationTime(Number(event.target.value))}
                          />
                        </article>
                      );
                    })
                  ) : (
                    <p>
                      This model has no embedded animation clips. Animated lessons can still use
                      effects on individual parts.
                    </p>
                  )}
                  <label className="annotation-field">
                    <span>Playback speed</span>
                    <select
                      value={playbackSpeed}
                      onChange={(event) => setPlaybackSpeed(Number(event.target.value))}
                    >
                      <option value={0.25}>0.25×</option>
                      <option value={0.5}>0.5×</option>
                      <option value={1}>1×</option>
                      <option value={2}>2×</option>
                    </select>
                  </label>
                  <label className="annotation-field">
                    <span>Opening animation</span>
                    <select
                      value={document.scene.default_animation_index ?? -1}
                      disabled={!loaded.animations.length}
                      onChange={(event) =>
                        commit({
                          ...document,
                          scene: {
                            ...document.scene,
                            default_animation_index: Number(event.target.value),
                          },
                        })
                      }
                    >
                      <option value={-1}>None</option>
                      {loaded.animations.map((clip, index) => (
                        <option key={index} value={index}>
                          {animationNames[String(index)] ?? (clip.name || `Animation ${index + 1}`)}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="annotation-check">
                    <input
                      type="checkbox"
                      checked={document.scene.autoplay_animation ?? false}
                      onChange={(event) =>
                        commit({
                          ...document,
                          scene: { ...document.scene, autoplay_animation: event.target.checked },
                        })
                      }
                    />{' '}
                    Play opening animation automatically
                  </label>
                </section>
              )}
              {activeTab === 'details' && (
                <section className="annotation-panel-copy" data-guide-target="details">
                  <h3>Lesson details</h3>
                  <p>
                    These details identify the lesson for learners and provide proper credit for the
                    model.
                  </p>
                  <label className="annotation-field">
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
                  <label className="annotation-field">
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
                  <label className="annotation-field">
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
                  <label className="annotation-field">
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
                  <label className="annotation-field">
                    <span>Learning summary</span>
                    <textarea
                      rows={4}
                      maxLength={20000}
                      value={document.scene.description ?? ''}
                      placeholder="What should learners understand after this lesson?"
                      onChange={(event) =>
                        commit({
                          ...document,
                          scene: { ...document.scene, description: event.target.value || null },
                        })
                      }
                    />
                  </label>
                  <label className="annotation-field">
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
                  <h4>3D model credit</h4>
                  <p>
                    Sketchfab ZIP credits are filled in automatically when the archive includes
                    attribution. You can review or add them here.
                  </p>
                  <label className="annotation-field">
                    <span>Model title</span>
                    <input
                      value={creditDraft.modelName}
                      onChange={(event) => updateCredit('modelName', event.target.value)}
                      placeholder="Name of the 3D model"
                    />
                  </label>
                  <label className="annotation-field">
                    <span>Creator name</span>
                    <input
                      value={creditDraft.authorName}
                      onChange={(event) => updateCredit('authorName', event.target.value)}
                      placeholder="Model creator"
                    />
                  </label>
                  <label className="annotation-field">
                    <span>Creator profile URL</span>
                    <input
                      type="url"
                      value={creditDraft.authorUrl}
                      onChange={(event) => updateCredit('authorUrl', event.target.value)}
                      placeholder="https://…"
                    />
                  </label>
                  <label className="annotation-field">
                    <span>License name</span>
                    <input
                      value={creditDraft.licenseLabel}
                      onChange={(event) => updateCredit('licenseLabel', event.target.value)}
                      placeholder="e.g. CC Attribution"
                    />
                  </label>
                  <label className="annotation-field">
                    <span>License URL (optional)</span>
                    <input
                      type="url"
                      value={creditDraft.licenseUrl ?? ''}
                      onChange={(event) => updateCredit('licenseUrl', event.target.value)}
                      placeholder="https://…"
                    />
                  </label>
                  <label className="annotation-field">
                    <span>Model source URL</span>
                    <input
                      type="url"
                      value={creditDraft.sourceUrl}
                      onChange={(event) => updateCredit('sourceUrl', event.target.value)}
                      placeholder="https://…"
                    />
                  </label>
                  {document.scene.model_attribution && (
                    <p className="annotation-credit-status" role="status">
                      Credit saved to this private lesson.
                    </p>
                  )}
                </section>
              )}
            </aside>
            <section
              className="annotation-viewport"
              aria-label="3D model editing canvas"
              data-guide-target="canvas"
              onPointerUp={() => setTourViewedModel(true)}
            >
              <div className="annotation-viewport-toolbar">
                <span>
                  <span className="annotation-live-dot" /> 3D canvas
                </span>
                <div>
                  <label className="annotation-animation-select">
                    <span>Animation</span>
                    <select
                      aria-label="Model animation"
                      value={clipIndex}
                      onChange={(event) => setClipIndex(Number(event.target.value))}
                    >
                      <option value={-1}>Paused</option>
                      {loaded.animations.map((clip, index) => (
                        <option key={index} value={index}>
                          {clip.name || `Animation ${index + 1}`}
                        </option>
                      ))}
                    </select>
                  </label>
                  <button
                    type="button"
                    className="annotation-secondary-button"
                    onClick={() => sourceInput.current?.click()}
                  >
                    <Upload size={14} /> Replace model
                  </button>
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
                </div>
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
                  showAnnotations
                  animationIndex={clipIndex}
                  playbackSpeed={playbackSpeed}
                  animationLoop={animationLoop}
                  seekTime={animationTime}
                  onAnimationTime={setAnimationTime}
                  onSurface={addPoint}
                  onMarker={(id) => {
                    setSelectedId(id);
                    focusPoint(id);
                  }}
                  selectedId={selectedId}
                  placing={placing}
                  readOnly={false}
                  controlsRef={orbitRef}
                  ambientIntensity={document.scene.ambient_intensity ?? 1.25}
                  keyIntensity={document.scene.light_intensity ?? 3}
                  lightPosition={document.scene.light_position ?? { x: 4, y: 6, z: 5 }}
                  autoRotate={autoRotate}
                />
              </Canvas>
              <div
                className={`annotation-canvas-message${placing ? ' is-active' : ''}`}
                role="status"
              >
                {placing ? (
                  <>
                    <MousePointer2 size={15} /> Click a surface to{' '}
                    {placingNew
                      ? 'place a teaching point'
                      : selected
                        ? 'move this point'
                        : 'place a teaching point'}
                  </>
                ) : (
                  <>
                    <Move3D size={15} /> Drag to rotate · scroll to zoom · select a numbered point
                    to edit
                  </>
                )}
              </div>
              {placing && (
                <button type="button" className="annotation-cancel-place" onClick={cancelPlacement}>
                  <X size={14} /> Cancel
                </button>
              )}
            </section>

            <aside
              className="annotation-inspector"
              aria-label="Selected point settings"
              data-guide-target="inspector"
            >
              {selected && translation ? (
                <>
                  <header>
                    <div>
                      <span>POINT {ordered.findIndex((item) => item.id === selected.id) + 1}</span>
                      <h2>Edit teaching point</h2>
                    </div>
                    <button
                      type="button"
                      className="annotation-icon-button"
                      aria-label="Delete teaching point"
                      onClick={() => removeAnnotation(selected.id)}
                    >
                      <Trash2 size={16} />
                    </button>
                  </header>
                  <label className="annotation-field">
                    <span>Model label</span>
                    <input
                      maxLength={1000}
                      value={selected.label}
                      onChange={(event) =>
                        updateAnnotation(selected.id, { label: event.target.value })
                      }
                    />
                  </label>
                  <fieldset className="annotation-color-field">
                    <legend>Marker color</legend>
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
                  <label className="annotation-field">
                    <span>Point attachment</span>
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
                      <option value="mesh">Attach to this model part</option>
                      <option value="world">Free-standing point</option>
                    </select>
                  </label>
                  <label className="annotation-field">
                    <span>Lesson language</span>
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
                    <button
                      type="button"
                      onClick={() => {
                        const code = window.prompt('Language code (for example, es or hi)');
                        if (code) addLanguage(code.trim());
                      }}
                    >
                      Add a language
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (!('speechSynthesis' in window)) return;
                        window.speechSynthesis.cancel();
                        window.speechSynthesis.speak(
                          new SpeechSynthesisUtterance(`${translation.title}. ${translation.body}`),
                        );
                      }}
                    >
                      Listen
                    </button>
                  </div>
                  <label className="annotation-field">
                    <span>Heading</span>
                    <input
                      maxLength={20000}
                      value={translation.title}
                      onChange={(event) => updateAnnotation(selected.id, {}, event.target.value)}
                    />
                  </label>
                  <label className="annotation-field">
                    <span>Explanation</span>
                    <textarea
                      rows={5}
                      maxLength={100000}
                      value={translation.body}
                      onChange={(event) =>
                        updateAnnotation(selected.id, {}, undefined, event.target.value)
                      }
                      placeholder="Explain what learners should notice…"
                    />
                  </label>
                  <label className="annotation-field" data-guide-target="effect">
                    <span>When selected</span>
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
                      <option value="isolate">Focus this part</option>
                      <option value="xray">Show through the model</option>
                      <option value="explode">Exploded view</option>
                    </select>
                  </label>
                  {!!loaded.animations.length && (
                    <label className="annotation-field">
                      <span>Play animation on selection</span>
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
                            {clip.name || `Animation ${index + 1}`}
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
                    Loop animation while this point is active
                  </label>
                  <div className="annotation-inspector-actions">
                    <button type="button" onClick={() => duplicateAnnotation(selected.id)}>
                      <Copy size={14} /> Duplicate
                    </button>
                    <button type="button" onClick={beginMovePoint}>
                      <Focus size={14} /> Move on model
                    </button>
                  </div>
                </>
              ) : (
                <div className="annotation-inspector-empty">
                  <div>
                    <Lightbulb size={18} />
                  </div>
                  <h2>
                    {activeTab === 'practice'
                      ? 'Build quick practice'
                      : activeTab === 'details'
                        ? 'Add a teaching point'
                        : 'Make the model teach'}
                  </h2>
                  <p>
                    {activeTab === 'practice'
                      ? 'Choose the model parts learners should identify or locate.'
                      : activeTab === 'details'
                        ? 'Add or reorder points, then edit each point’s text and visual effect.'
                        : 'Add a point on the model, then give learners a clear explanation and a visual cue.'}
                  </p>
                  {activeTab === 'labels' && (
                    <button
                      type="button"
                      className="annotation-primary-button"
                      onClick={beginAddPoint}
                    >
                      <Plus size={15} /> Add a teaching point
                    </button>
                  )}
                </div>
              )}
            </aside>
          </div>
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
                  seekTime={animationTime}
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
                  onMarker={selectLearnerPoint}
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
                />
              </Canvas>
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
                      </div>
                      <div className="annotation-learning-controls">
                        <button
                          type="button"
                          className="annotation-secondary-button"
                          onClick={() => goToStep(0)}
                        >
                          <RotateCcw size={14} /> Start over
                        </button>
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
                    </>
                  ) : (
                    <div className="annotation-inspector-empty">
                      <h2>Explore this 3D model</h2>
                      <p>There are no guided points yet. Rotate the model to explore it.</p>
                    </div>
                  )}
                  {!!loaded.animations.length && (
                    <label className="annotation-field">
                      <span>Model animation</span>
                      <select
                        value={clipIndex}
                        onChange={(event) => setClipIndex(Number(event.target.value))}
                      >
                        <option value={-1}>Paused</option>
                        {loaded.animations.map((clip, index) => (
                          <option key={index} value={index}>
                            {clip.name || `Animation ${index + 1}`}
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
                            : 'Select the part named below'}
                        </h2>
                        <p>
                          {document.translations.find(
                            (item) =>
                              item.annotation_id === currentQuestion.annotation_id &&
                              item.language_code === document.scene.default_language,
                          )?.title ||
                            document.annotations.find(
                              (item) => item.id === currentQuestion.annotation_id,
                            )?.label}
                          {currentQuestion.question_type === 'locate'
                            ? ' · Select a surface on the model to answer.'
                            : ''}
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
                                selectLearnerPoint(option.id);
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
