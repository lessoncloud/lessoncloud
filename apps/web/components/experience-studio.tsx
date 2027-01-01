'use client';
import { sceneBuilderPath, experienceGalleryPath } from '../lib/studio-paths';
import { SceneLabel } from './scene-label';

import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { buildExperience, type Experience } from '../lib/experience-playback';
import { hasContent as drawnContent } from './xr/xr-content';
import { wantedXR } from './xr/xr-start';
import { BiggerScreen } from './bigger-screen';
import { useEditorRoom } from '../lib/small-screen';
import { ExperiencePlayer } from './experience-player';
import { MotionInspector, TeacherGuide, SceneTimeline } from './experience-teaching';
import { SceneBuilderIcon } from './studio-tools';
import { Canvas } from '@react-three/fiber';
import {
  Grid,
  OrbitControls,
  TransformControls,
  PerspectiveCamera,
  OrthographicCamera,
} from '@react-three/drei';
import * as T from 'three';
import { clone } from 'three/examples/jsm/utils/SkeletonUtils.js';
import {
  ArrowLeft,
  Box,
  Camera,
  Copy,
  Eye,
  EyeOff,
  Focus,
  Grid2X2,
  Lock,
  Unlock,
  Move,
  Play,
  Plus,
  Redo2,
  Rotate3d,
  Save,
  Scaling,
  Sparkles,
  Trash2,
  Undo2,
  X,
} from 'lucide-react';
import { useSession } from '../lib/session';
import { uploadStudioModel } from '../lib/annotation-studio';
import { apiFetch, ApiRequestError, API_PUBLIC_BASE } from '../lib/api';
import {
  empty,
  example,
  home,
  localDraft,
  part,
  readModel,
  type Project,
  type Part,
  type Vec,
  type View,
  type Shape,
  type Draft,
} from '../lib/experience-scene';
import {
  LibraryModelPicker,
  SketchfabModelPicker,
  type PickedModel,
  type PickProgressHandler,
} from './studio-model-picker';
import { applySceneOps, CIRCUIT_EXAMPLE, WATER_EXAMPLE, type SceneOp } from '@lessoncloud/types/scene';
import { SimStore } from '../lib/sim/runtime';
import { SimLayer } from './sim/sim-layer';
import { SimPanel } from './sim/sim-panel';
import { SceneAiBar, type AiAnswer, type Hero } from './sim/scene-ai-bar';
import { SimJson } from './sim/sim-json';
import { ColourField, EntityInspector, VecFields } from './sim/entity-inspector';
import { BrandLogo } from './brand-logo';
import { ModelShareDialog, sharedModelUrl } from './model-ar';
import { LeaveDialog, ListingDialog, SceneShareMenu } from './scene-share-menu';
import css from './experience-studio.module.css';
import { SceneThumb } from './scene-thumb';
import { CardsSkeleton } from './skeletons';

type Tool = 'translate' | 'rotate' | 'scale';
const tools = [
  ['translate', Move],
  ['rotate', Rotate3d],
  ['scale', Scaling],
] as const;
const shapes: Shape[] = ['Sphere', 'Box', 'Cone', 'Cylinder', 'Ring'];
const vec = (v: T.Vector3): Vec => [v.x, v.y, v.z];

function Object3D({
  item,
  model,
  choose,
  active,
  tool,
  snap,
  change,
  preview,
}: {
  item: Part;
  model?: T.Group;
  choose: () => void;
  active: boolean;
  tool: Tool;
  snap: boolean;
  change: (patch: Partial<Part>) => void;
  preview: boolean;
}) {
  const instance = useMemo(() => model && clone(model), [model]);
  const [target, setTarget] = useState<T.Group | null>(null);
  if (!item.visible) return null;
  return (
    <>
      <group
        ref={setTarget}
        name={item.name}
        position={item.position}
        scale={item.scale}
        rotation={item.rotation}
        userData={{ partId: item.id, label: item.label, credit: item.credit }}
        onClick={(e) => {
          e.stopPropagation();
          if (!preview && e.delta < 4) choose();
        }}
      >
        {instance ? (
          <primitive object={instance} />
        ) : (
          <mesh>
            {item.shape === 'Sphere' ? (
              <sphereGeometry args={[1, 48, 32]} />
            ) : item.shape === 'Box' ? (
              <boxGeometry args={[1.6, 1.6, 1.6]} />
            ) : item.shape === 'Cone' ? (
              <coneGeometry args={[1, 2, 48]} />
            ) : item.shape === 'Ring' ? (
              <torusGeometry args={[1, 0.009, 10, 128]} />
            ) : (
              <cylinderGeometry args={[0.85, 0.85, 2, 48]} />
            )}
            <meshStandardMaterial color={item.color} roughness={0.58} />
          </mesh>
        )}
        {item.label && (
          <SceneLabel position={new T.Vector3(0, 1.28, 0)}>
            <span className={css.tag}>{item.label}</span>
          </SceneLabel>
        )}
      </group>
      {active && target && !item.locked && (
        <TransformControls
          object={target}
          mode={tool}
          size={0.8}
          translationSnap={snap ? 0.25 : null}
          rotationSnap={snap ? Math.PI / 12 : null}
          scaleSnap={snap ? 0.1 : null}
          onMouseUp={() =>
            change({
              position: vec(target.position),
              rotation: [target.rotation.x, target.rotation.y, target.rotation.z],
              scale: vec(target.scale),
            })
          }
        />
      )}
    </>
  );
}

/** Why a saved simulation didn't open, in words the person can act on. */
function openProblem(error: unknown) {
  const status = error instanceof ApiRequestError ? error.status : undefined;
  if (status === 404)
    return 'This simulation isn’t in the account you’re signed in to, or it was deleted. Sign in with the account that made it.';
  if (status === 401) return 'Sign in with the account that made this simulation, then open it again.';
  if (status) return 'The server couldn’t open the simulation just now. Try again in a moment.';
  return 'Could not open the simulation. Check your connection and try again.';
}

export default function ExperienceStudio() {
  const { session } = useSession();
  const key = session ? session.tenant.id + '/' + session.user.id : '';
  const room = useEditorRoom();
  if (!key || room === 'unknown') return <p>Opening studio…</p>;
  // A phone only views: a saved simulation opens in the viewer, and there is nothing to view without one.
  if (room === 'phone' && !new URLSearchParams(window.location.search).get('scene'))
    return <BiggerScreen tool="Build Simulation" href={experienceGalleryPath} back="Explore simulations" />;
  return <Editor key={key} storageKey={key} viewOnly={room !== 'open'} />;
}

function Editor({ storageKey, viewOnly }: { storageKey: string; viewOnly: boolean }) {
  const { session } = useSession();
  const [doc, setDoc] = useState(empty),
    [view, setView] = useState(home);
  const [selected, select] = useState(''),
    [tool, setTool] = useState<Tool>('translate');
  const [snap, setSnap] = useState(false),
    [grid, setGrid] = useState(true);
  const [student, setStudent] = useState<Experience>();
  const preview = !!student;
  const [guide, setGuide] = useState(false),
    [shot, setShot] = useState(-1);
  const [dragging, setDragging] = useState(false);
  const [source, setSource] = useState('Upload'),
    dialog = useRef<HTMLDialogElement>(null);
  const [published, setPublished] = useState<{ id: string; project: Project }>();
  const saved = useRef(empty);
  /** Where the person asked to go while changes were unsaved; the dialog asks what to do first. */
  const [leaving, setLeaving] = useState('');
  /** The question was answered, so the browser's own warning must not ask again. */
  const leavingNow = useRef(false);
  /** The simulation's public link code, or null while it is private. */
  const [shareCode, setShareCode] = useState<string | null>(null);
  const [shareOpen, setShareOpen] = useState(false);
  const [listed, setListed] = useState(false);
  const [listingOpen, setListingOpen] = useState(false);
  const [stopping, setStopping] = useState(false);
  useEffect(() => {
    function warn(event: BeforeUnloadEvent) {
      if (saved.current !== doc && !leavingNow.current) {
        event.preventDefault();
        event.returnValue = true;
      }
    }
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [doc]);
  const [busy, setBusyLabel] = useState('Opening studio…'),
    [progress, setProgress] = useState<number>(),
    [message, tell] = useState(''),
    /** Accepting an AI answer closes the start panel even when the scene is still bare. */
    [heroClosed, setHeroClosed] = useState(false);
  /** Shows the working card. `fraction` (0–1) fills its bar; without one the bar just moves. */
  function setBusy(label: string, fraction?: number) {
    setBusyLabel(label);
    setProgress(fraction === undefined ? undefined : Math.max(0, Math.min(1, fraction)));
  }
  const [undo, setUndo] = useState<Project[]>([]),
    [redo, setRedo] = useState<Project[]>([]);
  const assets = useRef<Record<string, T.Group>>({}),
    files = useRef<Record<string, Blob>>({});
  const scene = useRef<T.Group>(null);
  const current = useRef(home);
  const item = doc.parts.find((o) => o.id === selected);
  /** A selected simulation object is kept as `sim:<id>`, so its id can't be mistaken for a part's. */
  const simItem = doc.sim?.entities.find((e) => 'sim:' + e.id === selected);
  /** The colour given to an imported model, if any. */
  const tint = item && doc.sim?.modelEdits.find((m) => m.target === 'part:' + item.id && m.color);
  const simStore = useMemo(() => new SimStore(), []);
  // Moving or recolouring an object must not put the sliders back; only new values or formulas do.
  const simValues = JSON.stringify([doc.sim?.state, doc.sim?.derived]);
  const latestSim = useRef(doc.sim);
  latestSim.current = doc.sim;
  useEffect(() => simStore.load(latestSim.current), [simValues, simStore]);
  /** A scene can be only a simulation, with no models or shapes. */
  const hasContent = doc.parts.some((o) => o.visible) || !!doc.sim;
  const activeShot = doc.shots[shot];
  function go(v: View) {
    const { position, target, zoom, fov, ortho } = v;
    current.current = { position, target, zoom, fov, ortho };
    setView(current.current);
  }
  const recentDialog = useRef<HTMLDialogElement>(null);
  const [localCopy, setLocalCopy] = useState<Draft>();
  /** Opened from "Build Simulation": start empty with the AI bar ready. */
  const [simulationMode, setSimulationMode] = useState(false);
  /** What to build at once, when a prompt on Home opened the builder. */
  const [firstRequest, setFirstRequest] = useState('');
  const live = useRef(true);
  useEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
    };
  }, []);
  /** Puts a saved scene or the device draft on the stage, with its models loaded. */
  function load(source: Promise<Draft | undefined>) {
    return source
      .then(async (draft) => {
        if (!draft) return;
        // One unreadable model must not keep the rest of the simulation from opening.
        const models = (
          await Promise.all(
            Object.entries(draft.files).map(async ([id, file]) => {
              try {
                return [[id, await readModel(file)] as const];
              } catch {
                tell('A model in this simulation could not be read, so it is not shown.');
                return [];
              }
            }),
          )
        ).flat();
        if (live.current) {
          assets.current = Object.fromEntries(models);
          files.current = draft.files;
          draft.project.shots.forEach((s) => (s.id ??= crypto.randomUUID()));
          saved.current = draft.project;
          setDoc(draft.project);
          setUndo([]);
          setRedo([]);
          select('');
          setShot(-1);
          go(draft.view);
        }
      })
      .catch((error: unknown) => {
        if (live.current) tell(openProblem(error));
      })
      .finally(() => {
        if (live.current) setBusy('');
      });
  }
  // A link to a scene opens it. Coming back from connecting Sketchfab restores the draft saved
  // just before. Otherwise the builder opens on an empty scene with recent scenes to pick from.
  useEffect(() => {
    const sceneId = new URLSearchParams(window.location.search).get('scene');
    const resume = sessionStorage.getItem(RESUME_KEY);
    sessionStorage.removeItem(RESUME_KEY);
    if (sceneId) void load(openScene(sceneId));
    else if (resume) void load(localDraft(storageKey));
    else if (new URLSearchParams(window.location.search).get('mode') === 'simulation') {
      setSimulationMode(true);
      const url = new URL(window.location.href);
      const prompt = url.searchParams.get('prompt')?.trim();
      if (prompt) {
        setFirstRequest(prompt.slice(0, 2000));
        // A reload must not build, and charge for, the same thing again.
        url.searchParams.delete('prompt');
        window.history.replaceState(null, '', url.pathname + url.search);
      }
      setBusy('');
    } else {
      setBusy('');
      recentDialog.current?.showModal();
      localDraft(storageKey)
        .then((draft) => {
          if (live.current && (draft?.project.parts.length || draft?.project.sim)) setLocalCopy(draft);
        })
        .catch(() => {});
    }
  }, [storageKey]);
  function openRecent(source: Promise<Draft | undefined>, sceneId?: string) {
    recentDialog.current?.close();
    const url = new URL(window.location.href);
    if (sceneId) url.searchParams.set('scene', sceneId);
    else url.searchParams.delete('scene');
    window.history.replaceState(null, '', url.pathname + url.search);
    void load(source);
  }
  function edit(patch: Partial<Project>) {
    setUndo((u) => [...u.slice(-49), doc]);
    setRedo([]);
    setDoc({ ...doc, ...patch });
    tell('');
  }
  function history(back: boolean) {
    const stack = back ? undo : redo,
      last = stack.at(-1);
    if (!last) return;
    (back ? setUndo : setRedo)(stack.slice(0, -1));
    (back ? setRedo : setUndo)((s) => [...s, doc]);
    setDoc(last);
    setShot(-1);
    tell('');
  }
  function change(id: string, patch: Partial<Part>) {
    edit({ parts: doc.parts.map((o) => (o.id === id ? { ...o, ...patch } : o)) });
  }
  function add(o: Part) {
    edit({ parts: [...doc.parts, o] });
    select(o.id);
    dialog.current?.close();
  }
  function start(project: Project) {
    edit({ ...project, shots: project.shots.map((s) => ({ ...s, id: crypto.randomUUID() })) });
    select('');
    setShot(-1);
    go(home);
  }
  /** Applies a list of changes (from the AI or a starter) as one undo step. */
  async function applyOps(ops: SceneOp[], provenance?: AiAnswer['provenance']) {
    const result = applySceneOps(doc, ops);
    const project =
      provenance && result.project.sim ? { ...result.project, sim: { ...result.project.sim, provenance } } : result.project;
    if (result.changes.length) {
      edit(project);
      // A scene built from nothing opens on the view the AI framed for it.
      const opening = !doc.parts.length && !doc.sim ? project.shots[0] : undefined;
      if (opening) {
        go(opening);
        setShot(0);
      }
      await loadLibraryModels(project);
    }
    return result;
  }
  /** One change the teacher made by hand to the simulation; false when it doesn't fit the scene. */
  function simEdit(ops: SceneOp[]) {
    const { project, errors } = applySceneOps(doc, ops);
    if (errors.length) {
      tell('That change is outside what this scene allows, so it was not made.');
      return false;
    }
    edit(project);
    return true;
  }
  /** Colours a whole imported model, or gives it back its own colours. */
  function tintModel(o: Part, color: string | null) {
    const target = 'part:' + o.id;
    const at = doc.sim?.modelEdits.find((m) => m.target === target);
    if (at) {
      const bare = !Object.keys(at).some((k) => !['id', 'target', 'color'].includes(k));
      simEdit([
        !color && bare
          ? { op: 'remove', kind: 'modelEdit', id: at.id }
          : { op: 'update', kind: 'modelEdit', id: at.id, set: { color } },
      ]);
    } else if (color)
      simEdit([{ op: 'add', kind: 'modelEdit', item: { id: 'tint_' + crypto.randomUUID().slice(0, 8), target, color } }]);
  }
  /** Library models the AI added: fetch each once and show it. */
  async function loadLibraryModels(project: Project) {
    const wanted = [
      ...new Set(project.parts.flatMap((o) => (o.source && (!o.asset || !assets.current[o.asset]) ? [o.source] : []))),
    ];
    for (const source of wanted) {
      try {
        if (!assets.current[source]) {
          setBusy('Loading a model from your library…');
          const r = await fetch(`${API_PUBLIC_BASE}/learning/library/${source}/file`, { credentials: 'same-origin' });
          if (!r.ok) throw new Error();
          const blob = await r.blob();
          assets.current[source] = await readModel(blob);
          files.current[source] = blob;
        }
        if (!live.current) return;
        setDoc((d) => ({
          ...d,
          parts: d.parts.map((o) => (o.source === source && !o.asset ? { ...o, asset: source } : o)),
        }));
      } catch {
        tell('A model the AI picked could not be loaded from your library.');
      } finally {
        setBusy('');
      }
    }
  }
  /** The empty scene: one panel to describe it to the AI, or start from an example. */
  const addModel = { label: 'Add a model', icon: <Plus />, onClick: () => dialog.current?.showModal() };
  const earth = { label: 'Earth and Moon', icon: <Play />, onClick: () => start(example()) };
  const circuit = { label: 'Circuit simulation', icon: <Play />, onClick: () => starter(CIRCUIT_EXAMPLE) };
  const water = { label: 'Water tank', icon: <Play />, onClick: () => starter(WATER_EXAMPLE) };
  const emptyHero: Hero = simulationMode
    ? {
        title: 'Build a simulation',
        text: 'Describe what should happen. AI builds the 3D simulation with its animations, controls and notes, and you can change anything by asking again.',
        examples: [
          'A series circuit with a battery, switch and two bulbs, showing current flow',
          'The water cycle: evaporation from the sea, clouds and rain',
          'A pendulum with a length slider that shows how the period changes',
        ],
        starters: [{ ...circuit, primary: true }, water, earth, addModel],
      }
    : {
        title: 'Build a simulation',
        text: 'Describe it and AI builds it, or combine your own models, frame views and guide your learners.',
        examples: [
          'The solar system with orbits and a speed slider',
          'Plant cell parts with labels and notes',
          'A series circuit showing current flow',
        ],
        starters: [{ ...addModel, primary: true }, earth, circuit, water],
      };
  function starter(ops: SceneOp[]) {
    const { project } = applySceneOps(empty, ops);
    start(project);
    if (project.shots[0]) go(project.shots[0]);
  }
  /** Picking a model closes the picker at once; the download shows on the progress card. */
  const pickProgress: PickProgressHandler = (state) => {
    if (!state) return;
    if ('error' in state) {
      setBusy('');
      tell(state.error);
      return;
    }
    dialog.current?.close();
    // The bar and percentage show how far along it is; no file sizes.
    setBusy(`Adding ${state.title} to the scene`, state.total ? state.loaded / state.total : undefined);
  };
  async function importModel({ file, title, credit }: PickedModel) {
    dialog.current?.close();
    setBusy(`Placing ${title} in the scene · Reading the model`);
    try {
      const id = crypto.randomUUID();
      assets.current[id] = await readModel(file);
      files.current[id] = file;
      add(
        part('Model', { asset: id, name: title, credit, position: [doc.parts.length * 1.5, 0, 0] }),
      );
    } catch {
      tell('Could not open model. Use a self-contained GLB up to 200 MB.');
    } finally {
      setBusy('');
    }
  }
  /** Keeps the scene on this device while the page goes to Sketchfab to connect and comes back. */
  async function keepDraft() {
    setBusy('Keeping your work…');
    try {
      const used = Object.fromEntries(
        doc.parts.flatMap((o) => (o.asset ? [[o.asset, files.current[o.asset]!]] : [])),
      );
      await localDraft(storageKey, { project: doc, files: used, view: current.current });
      saved.current = doc;
      return true;
    } catch {
      tell('Could not save. Check available browser storage.');
      return false;
    } finally {
      setBusy('');
    }
  }
  /**
   * Saves the scene as a description: each model goes to the library once (a model that is already
   * there is reused), and the scene stores only which models it uses and where they sit.
   */
  async function saveScene(): Promise<string | null> {
    const title = doc.title.trim() || 'Simulation';
    try {
      const pending = [
        ...new Set(
          doc.parts.flatMap((o) =>
            o.shape === 'Model' && o.asset && !o.source && files.current[o.asset] ? [o.asset] : [],
          ),
        ),
      ];
      const sources: Record<string, string> = {};
      for (const [i, asset] of pending.entries()) {
        const name = doc.parts.find((o) => o.asset === asset)?.name || 'Model';
        const step = pending.length > 1 ? ` ${i + 1} of ${pending.length}` : '';
        setBusy(`Adding model${step} to Library · ${name}`, (i / pending.length) * 0.9);
        const model = await uploadStudioModel(files.current[asset]!, { scene: { title: name } }, (f) =>
          setBusy(`Adding model${step} to Library · ${name} · ${Math.round(f * 100)}%`, ((i + f) / pending.length) * 0.9),
        );
        sources[asset] = model.id;
      }
      setBusy('Saving the simulation…', pending.length ? 0.95 : undefined);
      const project: Project = {
        ...doc,
        parts: doc.parts.map((o) => (o.asset && sources[o.asset] ? { ...o, source: sources[o.asset] } : o)),
      };
      const body = { title, project: { ...project, sceneId: undefined }, view: current.current };
      const { scene: saved_ } = doc.sceneId
        ? await apiFetch<{ scene: { id: string } }>('/learning/library/scenes/' + doc.sceneId, {
            method: 'PUT',
            body,
          })
        : await apiFetch<{ scene: { id: string } }>('/learning/library/scenes', {
            method: 'POST',
            body,
          });
      const next = { ...project, sceneId: saved_.id };
      setDoc(next);
      saved.current = next;
      setPublished({ id: saved_.id, project: next });
      const url = new URL(window.location.href);
      url.searchParams.set('scene', saved_.id);
      window.history.replaceState(null, '', url);
      tell(
        pending.length
          ? 'Saved to your Library. Its models are stored once and reused.'
          : 'Saved to your Library. Choose Use in lesson to teach with it.',
      );
      return saved_.id;
    } catch (error) {
      const reason = error instanceof Error && error.message ? ` ${error.message}` : '';
      tell(`Could not save the simulation.${reason}`);
      return null;
    } finally {
      setBusy('');
    }
  }
  // A saved simulation may already have a public link.
  const sceneId = doc.sceneId;
  useEffect(() => {
    setShareCode(null);
    setListed(false);
    if (!sceneId) return;
    let active = true;
    apiFetch<{ code: string | null; listed: boolean }>(`/learning/library/${sceneId}/share`)
      .then((r) => {
        if (!active) return;
        setShareCode(r.code);
        setListed(r.listed);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [sceneId]);
  /** Opens the public link, saving first so it shows what is on screen. */
  async function sharePublicly() {
    const id = doc.sceneId && saved.current === doc ? doc.sceneId : await saveScene();
    if (!id) return;
    setBusy('Making the link…');
    try {
      const { code } = await apiFetch<{ code: string }>(`/learning/library/${id}/share`, { method: 'POST' });
      setShareCode(code);
      setShareOpen(true);
    } catch (error) {
      tell(`Could not make the public link. ${(error as Error).message}`);
    } finally {
      setBusy('');
    }
  }
  /** Shows the saved simulation in the public galleries, or takes it out. */
  async function changeListing(next: boolean) {
    setListingOpen(false);
    const id = !next || (doc.sceneId && saved.current === doc) ? doc.sceneId : await saveScene();
    if (!id) return;
    setBusy(next ? 'Listing the simulation…' : 'Removing the listing…');
    try {
      const r = await apiFetch<{ code: string | null; listed: boolean }>(`/learning/library/${id}/listing`, {
        method: 'PUT',
        body: { listed: next },
      });
      setShareCode(r.code);
      setListed(r.listed);
      tell(next ? 'Listed. Everyone can now find it in the Experience Gallery and on Explore.' : 'Removed from the galleries.');
    } catch (error) {
      tell(`Could not change the public listing. ${(error as Error).message}`);
    } finally {
      setBusy('');
    }
  }
  async function stopSharing() {
    setStopping(true);
    try {
      await apiFetch(`/learning/library/${doc.sceneId}/share`, { method: 'DELETE' });
      setShareCode(null);
      tell(listed ? 'Public link turned off, and removed from the galleries.' : 'Public link turned off.');
      setListed(false);
    } catch (error) {
      tell(`Could not turn off the link. ${(error as Error).message}`);
    } finally {
      setShareOpen(false);
      setStopping(false);
    }
  }
  function leave(href: string) {
    leavingNow.current = true;
    window.location.assign(href);
  }
  /** Header links ask about unsaved changes before leaving. */
  function guard(event: React.MouseEvent<HTMLAnchorElement>) {
    if (saved.current === doc || event.metaKey || event.ctrlKey || event.shiftKey) return;
    event.preventDefault();
    setLeaving(event.currentTarget.getAttribute('href')!);
  }
  /** A saved scene: its description, with each model loaded from the library. */
  async function openScene(id: string): Promise<Draft> {
    setBusy('Opening simulation…');
    const saved_ = await apiFetch<{ title: string; project: Project; view: View }>(
      '/learning/library/scenes/' + id,
    );
    const sources = [...new Set(saved_.project.parts.flatMap((o) => (o.source ? [o.source] : [])))];
    const loadedFiles: Record<string, Blob> = {};
    let done = 0;
    // Bytes read and expected per model; the bar follows bytes when every size is known.
    const loaded: Record<string, number> = {},
      expected: Record<string, number> = {};
    const report = () => {
      const totals = Object.values(expected);
      const fraction =
        sources.length && totals.length === sources.length && totals.every((n) => n > 0)
          ? Object.values(loaded).reduce((a, b) => a + b, 0) / totals.reduce((a, b) => a + b, 0)
          : sources.length
            ? done / sources.length
            : 1;
      setBusy(
        `Opening ${saved_.title || 'scene'} · ${
          sources.length === 1 ? '1 model' : `model ${Math.min(done + 1, sources.length)} of ${sources.length}`
        }`,
        0.05 + fraction * 0.95,
      );
    };
    report();
    await Promise.all(
      sources.map(async (source) => {
        const r = await fetch(`${API_PUBLIC_BASE}/learning/library/${source}/file`, {
          credentials: 'same-origin',
        });
        if (r.ok) {
          expected[source] = Number(r.headers.get('content-length')) || 0;
          const reader = r.body?.getReader();
          if (reader) {
            const chunks: Uint8Array[] = [];
            loaded[source] = 0;
            for (;;) {
              const { done: end, value } = await reader.read();
              if (end) break;
              chunks.push(value);
              loaded[source] += value.byteLength;
              report();
            }
            loadedFiles[source] = new Blob(chunks as BlobPart[], {
              type: r.headers.get('content-type') ?? 'model/gltf-binary',
            });
          } else loadedFiles[source] = await r.blob();
        }
        done += 1;
        report();
      }),
    );
    if (Object.keys(loadedFiles).length < sources.length)
      tell('A model in this simulation is no longer in your library.');
    return {
      project: {
        ...saved_.project,
        title: saved_.project.title || saved_.title,
        sceneId: id,
        parts: saved_.project.parts.map((o) =>
          o.source && loadedFiles[o.source] ? { ...o, asset: o.source } : { ...o, asset: undefined },
        ),
      },
      view: saved_.view,
      files: loadedFiles,
    };
  }
  /** One self-contained GLB of the scene, packed on request for offline use or sharing. */
  async function exportFile() {
    if (!scene.current) return;
    setBusy('Packing the simulation…');
    // Textures are written as JPEG unless they carry transparency: PNG re-encoding of large scanned
    // textures is what made saving slow, and it multiplied the file size.
    const restore: (() => void)[] = [];
    try {
      const { GLTFExporter } = await import('three/examples/jsm/exporters/GLTFExporter.js');
      const { root, animations } = buildExperience(
        scene.current,
        doc,
        current.current,
        assets.current,
      );
      root.traverse((o) => {
        const mats = (o as { material?: unknown }).material;
        for (const m of (Array.isArray(mats) ? mats : mats ? [mats] : []) as Record<
          string,
          unknown
        >[]) {
          const seeThrough = !!m.transparent || Number(m.alphaTest) > 0;
          for (const [key, value] of Object.entries(m)) {
            const tex = value as { isTexture?: boolean; userData?: Record<string, unknown> } | null;
            if (!tex?.isTexture || !tex.userData) continue;
            if (key === 'alphaMap' || (key === 'map' && seeThrough)) continue;
            const before = tex.userData.mimeType;
            tex.userData.mimeType = 'image/jpeg';
            restore.push(() => {
              if (before === undefined) delete tex.userData!.mimeType;
              else tex.userData!.mimeType = before;
            });
          }
        }
      });
      // Let the "Packing" message paint before the exporter takes the main thread.
      await new Promise((r) => setTimeout(r, 30));
      const result = await new GLTFExporter().parseAsync(root, {
        binary: true,
        onlyVisible: true,
        maxTextureSize: 2048,
        animations,
      });
      if (!(result instanceof ArrayBuffer)) throw new Error();
      if (result.byteLength > 200 * 1024 * 1024) {
        tell('This simulation exceeds 200 MB. Hide a model or use smaller files.');
        return;
      }
      const link = document.createElement('a');
      link.href = URL.createObjectURL(new Blob([result], { type: 'model/gltf-binary' }));
      link.download = (doc.title.trim() || 'Simulation').replace(/[\\/:*?"<>|]+/g, ' ').slice(0, 80) + '.glb';
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
      tell('Simulation exported as one GLB file.');
    } catch {
      tell('Could not export the simulation. Hide a large model and try again.');
    } finally {
      for (const undo of restore) undo();
      setBusy('');
    }
  }
  function visit(i: number) {
    setShot(i);
    if (doc.shots[i]) go(doc.shots[i]);
  }
  function toggle() {
    if (student) {
      setStudent(undefined);
      return;
    }
    if (!scene.current) return;
    try {
      tell('');
      setStudent(buildExperience(scene.current, doc, current.current, assets.current));
    } catch {
      tell('Could not prepare preview. Check the model clips and simulation details.');
    }
  }
  // A QR code for AR or VR, and any phone, opens the finished simulation, not the builder.
  const openPreview = useRef(() => {});
  openPreview.current = () => {
    if (!student) toggle();
  };
  const sceneOpen = !busy && !!doc.sceneId && hasContent;
  // Simulation objects are drawn outside this group, so only parts are waited for.
  const hasParts = doc.parts.some((o) => o.visible);
  useEffect(() => {
    if (!sceneOpen || !(viewOnly || wantedXR())) return;
    // A slow phone draws the models a while after the simulation opens: wait until nothing more appears.
    let last = -1;
    const timer = setInterval(() => {
      const size = drawnContent(scene.current);
      if (!scene.current || (hasParts && !size) || size !== last) {
        last = size;
        return;
      }
      clearInterval(timer);
      openPreview.current();
    }, 300);
    return () => clearInterval(timer);
    // Only when it opens: narrowing a window later must not start the viewer.
  }, [sceneOpen, hasParts]);
  function reorder(offset: number) {
    const shots = [...doc.shots];
    const [moved] = shots.splice(shot, 1);
    if (!moved) return;
    shots.splice(shot + offset, 0, moved);
    edit({ shots });
    setShot(shot + offset);
  }
  const cameraProps = { makeDefault: true, position: view.position, near: 0.01, far: 2000 };
  const credits = Array.from(new Set(doc.parts.map((o) => o.credit).filter(Boolean)));
  return (
    <div className={css.studio}>
      {viewOnly && !preview && !busy && (
        <BiggerScreen
          cover
          tool="Build Simulation"
          onView={hasContent ? toggle : undefined}
          href={experienceGalleryPath}
          back="Explore simulations"
        />
      )}
      <header>
        <a href={experienceGalleryPath} aria-label="Back to Experience Gallery" onClick={guard}>
          <ArrowLeft size={18} />
        </a>
        <a className={css.brand} href="/workspace" aria-label="LessonCloud home" title="LessonCloud" onClick={guard}>
          <BrandLogo kind="icon" size={34} />
        </a>
        <div>
          <strong className="flex items-center gap-1"><SceneBuilderIcon size={16} /> Build Simulation</strong>
          <input
            aria-label="Experience title"
            readOnly={preview}
            value={doc.title}
            onChange={(e) => edit({ title: e.target.value })}
          />
        </div>
        {!preview && (
          <>
            {published?.project === doc && (
              <a href={'/workspace/lesson-builder?model=' + encodeURIComponent(published.id)}>
                Use in lesson →
              </a>
            )}
            <button aria-expanded={guide} onClick={() => setGuide(!guide)}>
              Teacher guide
            </button>
            <button title="Undo" disabled={!undo.length} onClick={() => history(true)}>
              <Undo2 />
            </button>
            <button title="Redo" disabled={!redo.length} onClick={() => history(false)}>
              <Redo2 />
            </button>
            <button
              disabled={!hasContent || !!busy}
              title="Save to your account, so you can open it on any device"
              onClick={() => void saveScene()}
            >
              <Save />
              Save
            </button>
            <SceneShareMenu
              inLibrary={!!doc.sceneId}
              isPublic={!!shareCode}
              isListed={listed}
              onListing={() => setListingOpen(true)}
              disabled={!hasContent || !!busy}
              onLibrary={() => void saveScene()}
              onLink={() => void sharePublicly()}
              onExport={() => void exportFile()}
            />
          </>
        )}
        <button
          disabled={!preview && !hasContent}
          className={css.primary}
          onClick={toggle}
        >
          {preview ? <X /> : <Play />}
          {preview ? 'Exit preview' : 'Preview'}
        </button>
      </header>
      <main className={preview ? css.full : ''}>
        {!preview && (
          <aside>
            <h3>
              Scene <small>{doc.parts.length + (doc.sim?.entities.length ?? 0)}</small>
            </h3>
            <button className={css.primary} onClick={() => dialog.current?.showModal()}>
              <Plus />
              Add model
            </button>
            <div className={css.shapes}>
              {shapes.map((shape) => (
                <button
                  key={shape}
                  onClick={() => add(part(shape, { position: [doc.parts.length * 1.5, 0, 0] }))}
                >
                  {shape}
                </button>
              ))}
            </div>
            {doc.parts.map((o) => (
              <div key={o.id} className={css.row} data-active={o === item}>
                <button onClick={() => select(o.id)}>
                  <Box />
                  <span>{o.name}</span>
                </button>
                <button
                  title={o.locked ? 'Unlock' : 'Lock'}
                  onClick={() => change(o.id, { locked: !o.locked })}
                >
                  {o.locked ? <Lock /> : <Unlock />}
                </button>
                <button
                  title={o.visible ? 'Hide' : 'Show'}
                  onClick={() => change(o.id, { visible: !o.visible })}
                >
                  {o.visible ? <Eye /> : <EyeOff />}
                </button>
              </div>
            ))}
            {doc.sim && (doc.sim.entities.length > 0 || doc.sim.behaviours.length > 0) && (
              <>
                <div className={css.simHead} title="Choose an object here or in the scene to move, turn, resize or recolour it.">
                  <Sparkles />
                  <span>
                    Simulation · {doc.sim.entities.length} {doc.sim.entities.length === 1 ? 'object' : 'objects'}
                    {doc.sim.behaviours.length ? `, ${doc.sim.behaviours.length} animated` : ''}
                  </span>
                </div>
                {simRows(doc.sim.entities).map(({ e, depth }) => (
                  <div key={e.id} className={css.row} style={{ paddingLeft: depth * 14 }} data-hidden={e.hidden || undefined} data-active={e === simItem}>
                    <button className={css.simName} aria-pressed={e === simItem} onClick={() => select('sim:' + e.id)}>
                      <span>{e.name || simKindName(e)}</span>
                    </button>
                    <button
                      title={e.hidden ? 'Show' : 'Hide'}
                      aria-label={`${e.hidden ? 'Show' : 'Hide'} ${e.name || e.id}`}
                      onClick={() =>
                        void applyOps([{ op: 'update', kind: 'entity', id: e.id, set: { hidden: e.hidden ? null : true } }])
                      }
                    >
                      {e.hidden ? <EyeOff /> : <Eye />}
                    </button>
                    <button
                      title="Delete"
                      aria-label={`Delete ${e.name || e.id}`}
                      onClick={() => void applyOps([{ op: 'remove', kind: 'entity', id: e.id }])}
                    >
                      <Trash2 />
                    </button>
                  </div>
                ))}
              </>
            )}
            <h3>Learning goal</h3>
            <textarea
              value={doc.goal ?? ''}
              aria-label="Learning goal"
              placeholder="What will students be able to explain?"
              onChange={(e) => edit({ goal: e.target.value })}
            />
            <h3>Camera tour</h3>
            {doc.shots.map((s, i) => (
              <button key={i} data-active={shot === i} onClick={() => visit(i)}>
                {i + 1}. {s.title}
              </button>
            ))}
            <button
              onClick={() => {
                edit({
                  shots: [
                    ...doc.shots,
                    {
                      ...current.current,
                      id: crypto.randomUUID(),
                      title: 'View ' + (doc.shots.length + 1),
                      note: '',
                    },
                  ],
                });
                setShot(doc.shots.length);
              }}
            >
              <Camera />
              Capture view
            </button>
            <p>Orbit to frame a subject, then capture a view and add a teaching note.</p>
            <button onClick={() => start(empty)}>New simulation</button>
          </aside>
        )}
        <section style={{ background: doc.sky }}>
          <Canvas
            camera={{ position: home.position }}
            onPointerMissed={() => select('')}
            frameloop="demand"
          >
            {view.ortho ? (
              <OrthographicCamera key={JSON.stringify(view)} {...cameraProps} zoom={view.zoom} />
            ) : (
              <PerspectiveCamera key={JSON.stringify(view)} {...cameraProps} fov={view.fov} />
            )}
            <OrbitControls
              key={'orbit' + JSON.stringify(view)}
              makeDefault
              target={view.target}
              enableDamping={false}
              onChange={(e) => {
                if (e) {
                  const c = e.target.object;
                  current.current = {
                    ...view,
                    position: vec(c.position),
                    target: vec(e.target.target),
                    zoom: c.zoom,
                  };
                }
              }}
            />
            <ambientLight intensity={doc.ambient} />
            <directionalLight position={[5, 7, 4]} intensity={doc.light} />
            {!preview && grid && (
              <Grid
                infiniteGrid
                fadeDistance={35}
                position={[0, -1.01, 0]}
                cellColor="#acb7d2"
                sectionColor="#8596b9"
                sectionSize={2}
              />
            )}
            {doc.ground && (
              <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -1.02, 0]}>
                <planeGeometry args={[100, 100]} />
                <meshStandardMaterial color="#bac6da" />
              </mesh>
            )}
            <group ref={scene}>
              {doc.parts.map((o) => (
                <Object3D
                  key={o.id}
                  item={o}
                  model={o.asset ? assets.current[o.asset] : undefined}
                  active={!preview && o === item}
                  choose={() => select(o.id)}
                  change={(patch) => change(o.id, patch)}
                  {...{ tool, snap, preview }}
                />
              ))}
            </group>
            {doc.sim && !preview && (
              <SimLayer
                sim={doc.sim}
                store={simStore}
                root={() => scene.current}
                edit={{
                  selected: simItem?.id ?? '',
                  select: (id) => select('sim:' + id),
                  tool,
                  snap,
                  apply: simEdit,
                }}
              />
            )}
          </Canvas>
          {doc.sim && !preview && <SimPanel sim={doc.sim} store={simStore} />}
          {!preview && (
            <SceneAiBar
              doc={doc}
              scene={scene}
              assets={assets}
              apply={(answer) => applyOps(answer.ops, answer.provenance)}
              autoFocus={simulationMode}
              request={firstRequest}
              hero={!doc.parts.length && !doc.sim && !heroClosed ? emptyHero : undefined}
              undo={() => history(true)}
              onAccept={() => setHeroClosed(true)}
            />
          )}
          {!preview && (
            <div className={css.tools}>
              {tools.map(([name, Icon]) => (
                <button
                  key={name}
                  title={name}
                  data-active={tool === name}
                  onClick={() => setTool(name)}
                >
                  <Icon />
                </button>
              ))}
              <button data-active={snap} onClick={() => setSnap(!snap)}>
                Snap
              </button>
              <button title="Grid" data-active={grid} onClick={() => setGrid(!grid)}>
                <Grid2X2 />
              </button>
              <button title="Reset view" onClick={() => go(home)}>
                <Focus />
              </button>
            </div>
          )}
          {doc.parts.some(
            (o) => o.visible && o.asset && assets.current[o.asset]?.animations.length,
          ) ? (
            <SceneTimeline
              doc={doc}
              models={assets.current}
              selected={selected}
              select={(id) => {
                select(id);
                setShot(-1);
              }}
            />
          ) : (
            <span className={css.hint}>Drag to orbit · Right-drag to pan · Scroll to zoom</span>
          )}
          {guide && (
            <TeacherGuide
              doc={doc}
              close={() => setGuide(false)}
              tryExample={() => start(example())}
              preview={toggle}
            />
          )}
          {student && (
            <div className={css.student}>
              <ExperiencePlayer
                experience={student}
                handoffUrl={shareCode ? sharedModelUrl(shareCode) : undefined}
                handoffNote={
                  !doc.sceneId
                    ? 'Save this simulation first. Until then the code opens an empty builder on the other device.'
                    : saved.current !== doc
                      ? 'The other device opens the last saved version. Save to include your latest changes.'
                      : shareCode
                        ? 'This simulation has a public link, so it opens without signing in.'
                        : undefined
                }
              />
            </div>
          )}
          {credits.length > 0 && (
            <details className={css.credits}>
              <summary>Model credits</summary>
              {credits.map(
                (c, i) =>
                  c && (
                    <p key={i}>
                      <a href={c.sourceUrl} target="_blank" rel="noreferrer">
                        {c.modelName}
                      </a>{' '}
                      · {c.authorName} · {c.licenseLabel}
                    </p>
                  ),
              )}
            </details>
          )}
        </section>
        {!preview && (
          <aside>
            {activeShot && (
              <>
                <h3>
                  View {shot + 1}
                  <button
                    title="Move view earlier"
                    disabled={shot === 0}
                    onClick={() => reorder(-1)}
                  >
                    ↑
                  </button>
                  <button
                    title="Move view later"
                    disabled={shot === doc.shots.length - 1}
                    onClick={() => reorder(1)}
                  >
                    ↓
                  </button>
                </h3>
                <input
                  aria-label="View title"
                  value={activeShot.title}
                  onChange={(e) =>
                    edit({
                      shots: doc.shots.map((s, i) =>
                        i === shot ? { ...s, title: e.target.value } : s,
                      ),
                    })
                  }
                />
                <textarea
                  placeholder="Teaching note"
                  aria-label="Teaching note"
                  value={activeShot.note}
                  onChange={(e) =>
                    edit({
                      shots: doc.shots.map((s, i) =>
                        i === shot ? { ...s, note: e.target.value } : s,
                      ),
                    })
                  }
                />
                {(['question', 'answer'] as const).map((field) => (
                  <textarea
                    key={field}
                    aria-label={field === 'question' ? 'Student question' : 'Explanation'}
                    placeholder={
                      field === 'question'
                        ? 'Ask students what they notice'
                        : 'Explanation to reveal'
                    }
                    value={activeShot[field] ?? ''}
                    onChange={(e) =>
                      edit({
                        shots: doc.shots.map((s, i) =>
                          i === shot ? { ...s, [field]: e.target.value } : s,
                        ),
                      })
                    }
                  />
                ))}
                <div>
                  <button
                    onClick={() =>
                      edit({
                        shots: doc.shots.map((s, i) =>
                          i === shot ? { ...s, ...current.current } : s,
                        ),
                      })
                    }
                  >
                    Update camera
                  </button>
                  <button
                    title="Delete view"
                    onClick={() => {
                      edit({
                        shots: doc.shots.filter((_, i) => i !== shot),
                        parts: doc.parts.map((o) =>
                          o.motion && o.motion.trigger === activeShot.id
                            ? { ...o, motion: { ...o.motion, trigger: 'click' } }
                            : o,
                        ),
                      });
                      setShot(-1);
                    }}
                  >
                    <Trash2 />
                  </button>
                </div>
              </>
            )}
            {item && (
              <>
                <h3>
                  Object{' '}
                  <button
                    title="Duplicate"
                    onClick={() =>
                      add({
                        ...item,
                        id: crypto.randomUUID(),
                        name: item.name + ' copy',
                        position: [item.position[0] + 1, ...item.position.slice(1)] as Vec,
                      })
                    }
                  >
                    <Copy />
                  </button>
                  <button
                    title="Delete object"
                    disabled={item.locked}
                    onClick={() => {
                      edit({ parts: doc.parts.filter((o) => o !== item) });
                      select('');
                    }}
                  >
                    <Trash2 />
                  </button>
                </h3>
                <fieldset disabled={item.locked}>
                  <input
                    aria-label="Object name"
                    value={item.name}
                    onChange={(e) => change(item.id, { name: e.target.value })}
                  />
                  <input
                    aria-label="Label"
                    placeholder="On-screen label"
                    value={item.label}
                    onChange={(e) => change(item.id, { label: e.target.value })}
                  />
                  {item.asset && (
                    <MotionInspector
                      item={item}
                      shots={doc.shots}
                      clips={assets.current[item.asset]?.animations ?? []}
                      update={(patch) => change(item.id, patch)}
                    />
                  )}
                  {(['position', 'rotation', 'scale'] as const).map((prop) => (
                    <VecFields
                      key={prop}
                      id={item.id}
                      name={prop === 'rotation' ? 'rotation (°)' : prop}
                      value={item[prop]}
                      factor={prop === 'rotation' ? 180 / Math.PI : 1}
                      step={prop === 'rotation' ? 5 : 0.1}
                      max={10000}
                      positive={prop === 'scale'}
                      onChange={(next) => change(item.id, { [prop]: next })}
                    />
                  ))}
                  {item.shape !== 'Model' && !item.asset ? (
                    <ColourField value={item.color} onChange={(color) => change(item.id, { color })} />
                  ) : (
                    <>
                      <ColourField value={tint?.color ?? '#ffffff'} onChange={(color) => tintModel(item, color)} />
                      {tint && <button onClick={() => tintModel(item, null)}>Use original colours</button>}
                    </>
                  )}
                </fieldset>
              </>
            )}
            {simItem && doc.sim && (
              <EntityInspector
                key={simItem.id}
                e={simItem}
                sim={doc.sim}
                kindName={simKindName(simItem)}
                apply={simEdit}
                remove={() => {
                  simEdit([{ op: 'remove', kind: 'entity', id: simItem.id }]);
                  select('');
                }}
              />
            )}
            <SimJson doc={doc} onApply={(sim) => edit({ sim })} />
            <h3>Camera</h3>
            <select
              aria-label="Camera type"
              value={view.ortho ? 'Orthographic' : 'Perspective'}
              onChange={(e) =>
                go({
                  ...current.current,
                  ortho: e.target.value === 'Orthographic',
                  zoom: e.target.value === 'Orthographic' ? 65 : 1,
                })
              }
            >
              <option>Perspective</option>
              <option>Orthographic</option>
            </select>
            {!view.ortho && (
              <label>
                FOV {view.fov}°{' '}
                <input
                  type="range"
                  min="15"
                  max="100"
                  value={view.fov}
                  onChange={(e) => go({ ...current.current, fov: +e.target.value })}
                />
              </label>
            )}
            <h3>Environment</h3>
            <label>
              Background
              <input type="color" value={doc.sky} onChange={(e) => edit({ sky: e.target.value })} />
            </label>
            {(['light', 'ambient'] as const).map((k) => (
              <label key={k}>
                {k === 'light' ? 'Sun' : 'Ambient'}
                <input
                  type="range"
                  min="0"
                  max="6"
                  step=".05"
                  value={doc[k]}
                  onChange={(e) => edit({ [k]: +e.target.value })}
                />
              </label>
            ))}
            <label>
              Ground plane
              <input
                type="checkbox"
                checked={doc.ground}
                onChange={(e) => edit({ ground: e.target.checked })}
              />
            </label>
          </aside>
        )}
      </main>
      {shareOpen && shareCode && createPortal(
        <ModelShareDialog
          code={shareCode}
          title={doc.title.trim() || 'Simulation'}
          about="Anyone with this link can open the simulation and use its controls, without signing in. They can’t edit it, and they always see your latest saved version."
          busy={stopping}
          onStop={() => void stopSharing()}
          onClose={() => setShareOpen(false)}
        />,
        // Outside the builder, whose own dialog styles would stretch it.
        document.body,
      )}
      {leaving && !busy && (
        <LeaveDialog
          canSave={hasContent}
          busy={!!busy}
          onStay={() => setLeaving('')}
          onDiscard={() => leave(leaving)}
          onSave={() => {
            const href = leaving;
            setLeaving('');
            void saveScene().then((id) => id && leave(href));
          }}
        />
      )}
      {busy && <BusyCard label={busy} progress={progress} />}
      {message && (
        <button className={css.toast} onClick={() => tell('')}>
          {message}
          <X />
        </button>
      )}
      <dialog ref={dialog} aria-label="Add model">
        <h2>
          Add model{' '}
          <button title="Close" onClick={() => dialog.current?.close()}>
            <X />
          </button>
        </h2>
        <div className={css.tabs}>
          {['Upload', 'Model library', 'Sketchfab'].map((s) => (
            <button key={s} data-active={source === s} onClick={() => setSource(s)}>
              {s}
            </button>
          ))}
        </div>
        <div className="studio-import-body">
          {source === 'Upload' ? (
            <label
              className={css.upload}
              data-dragging={dragging || undefined}
              onDragOver={(e) => {
                e.preventDefault();
                setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragging(false);
                const file = e.dataTransfer.files?.[0];
                if (!file) return;
                if (!/\.glb$/i.test(file.name)) return tell('Choose a .glb file.');
                void importModel({ file, title: file.name.replace(/\.glb$/i, ''), credit: null });
              }}
            >
              <span className={css.uploadIcon}>
                <Box size={30} />
              </span>
              <strong>Drop a 3D model here</strong>
              <span className={css.uploadHint}>A self-contained .glb file, up to 200 MB</span>
              <span className={css.uploadButton}>Choose a file</span>
              <input
                className={css.uploadInput}
                type="file"
                accept=".glb"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file)
                    void importModel({
                      file,
                      title: file.name.replace(/\.glb$/i, ''),
                      credit: null,
                    });
                  e.target.value = '';
                }}
              />
            </label>
          ) : source === 'Sketchfab' ? (
            <SketchfabModelPicker
              beforeConnect={async () => {
                const ok = await keepDraft();
                if (ok) sessionStorage.setItem(RESUME_KEY, '1');
                return ok;
              }}
              returnTo={sceneBuilderPath}
              onPick={importModel}
              onProgress={pickProgress}
            />
          ) : (
            <LibraryModelPicker onPick={importModel} onProgress={pickProgress} />
          )}
        </div>
      </dialog>
      {listingOpen && (
        <ListingDialog
          listed={listed}
          author={session?.user.fullName || 'your name'}
          busy={!!busy}
          onChange={(next) => void changeListing(next)}
          onClose={() => setListingOpen(false)}
        />
      )}
      <RecentScenes
        dialog={recentDialog}
        localCopy={localCopy}
        onLocal={() => localCopy && openRecent(Promise.resolve(localCopy))}
        onScene={(id) => openRecent(openScene(id), id)}
      />
    </div>
  );
}

const RESUME_KEY = 'scene-builder:resume';

/** Recent scenes, shown when the builder opens on an empty scene. */
function RecentScenes({
  dialog,
  localCopy,
  onLocal,
  onScene,
}: {
  dialog: React.RefObject<HTMLDialogElement | null>;
  localCopy?: Draft;
  onLocal: () => void;
  onScene: (id: string) => void;
}) {
  const [scenes, setScenes] = useState<
    { id: string; title: string; createdAt: string; thumbnail?: string }[]
  >();
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let active = true;
    apiFetch<{
      models: { id: string; title: string; createdAt: string; metadata: { kind?: string; thumbnail?: unknown } }[];
    }>('/learning/library')
      .then(({ models }) => {
        if (!active) return;
        setScenes(
          models
            .filter((m) => m.metadata.kind === 'scene')
            .slice(0, 12)
            .map((m) => ({
              id: m.id,
              title: m.title,
              createdAt: m.createdAt,
              thumbnail:
                typeof m.metadata.thumbnail === 'string' &&
                /^data:image\/(jpeg|png|webp);base64,/.test(m.metadata.thumbnail)
                  ? m.metadata.thumbnail
                  : undefined,
            })),
        );
      })
      .catch(() => active && setFailed(true));
    return () => {
      active = false;
    };
  }, []);
  const date = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
  return (
    <dialog
      ref={dialog}
      className={css.recent}
      aria-labelledby="recent-scenes-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) e.currentTarget.close();
      }}
    >
      <h2 id="recent-scenes-title">
        Recent scenes
        <button title="Close" aria-label="Close" onClick={() => dialog.current?.close()}>
          <X />
        </button>
      </h2>
      <p className={css.recentLead}>Pick up a simulation, or close this to start with an empty one.</p>
      <div className={css.recentGrid}>
        <button className={css.recentCard} data-empty onClick={() => dialog.current?.close()}>
          <span className={css.recentThumb}>
            <Plus size={28} />
          </span>
          <strong>Empty simulation</strong>
          <small>Start from scratch</small>
        </button>
        {localCopy && (
          <button className={css.recentCard} onClick={onLocal}>
            <span className={css.recentThumb}>
              <Save size={26} />
            </span>
            <strong>{localCopy.project.title || 'Untitled simulation'}</strong>
            <small>
              Draft on this device · {localCopy.project.parts.length}{' '}
              {localCopy.project.parts.length === 1 ? 'object' : 'objects'}
            </small>
          </button>
        )}
        {scenes?.map((scene) => (
          <button key={scene.id} className={css.recentCard} onClick={() => onScene(scene.id)}>
            <span className={css.recentThumb}>
              <SceneThumb sceneId={scene.id} screenshot={scene.thumbnail} fallback={<Box size={26} />} />
            </span>
            <strong>{scene.title}</strong>
            <small>Saved {date.format(new Date(scene.createdAt))}</small>
          </button>
        ))}
      </div>
      {!scenes && !failed && <CardsSkeleton label="Loading your simulations…" count={3} grid={css.recentGrid} />}
      {failed && <p className={css.recentLead}>Your saved simulations couldn’t load. You can still start an empty one.</p>}
      {scenes && !scenes.length && !localCopy && (
        <p className={css.recentLead}>No saved simulations yet. Simulations you save to Library appear here.</p>
      )}
    </dialog>
  );
}

/** The working card shown over the studio: what is happening, the detail, and how far along. */
function BusyCard({ label, progress }: { label: string; progress?: number }) {
  const [title, ...details] = label.replace(/…$/, '').split(' · ');
  const percent = progress === undefined ? undefined : Math.round(progress * 100);
  return (
    <div className={css.busy} role="status" aria-live="polite">
      <div className={css.busyCard}>
        <span className={css.busyIcon} aria-hidden="true">
          <span className={css.busySpinner} />
          <Sparkles size={18} />
        </span>
        <strong>{title}</strong>
        {details.length > 0 && <small>{details.join(' · ')}</small>}
        <span
          className={css.busyBar}
          role="progressbar"
          aria-label={title}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={percent}
          data-indeterminate={percent === undefined || undefined}
        >
          <span style={percent === undefined ? undefined : { width: `${percent}%` }} />
        </span>
        {percent !== undefined && <em>{percent}%</em>}
      </div>
    </div>
  );
}

type SimEntity = NonNullable<Project['sim']>['entities'][number];

/** Simulation objects in list order, each child right under its parent and indented. */
function simRows(entities: SimEntity[]) {
  const ids = new Set(entities.map((e) => e.id));
  const kids = new Map<string, SimEntity[]>();
  for (const e of entities) {
    const parent = e.parent && ids.has(e.parent) ? e.parent : '';
    kids.set(parent, [...(kids.get(parent) ?? []), e]);
  }
  const rows: { e: SimEntity; depth: number }[] = [];
  const walk = (parent: string, depth: number) => {
    for (const e of kids.get(parent) ?? []) {
      rows.push({ e, depth: Math.min(depth, 4) });
      if (depth < 8) walk(e.id, depth + 1);
    }
  };
  walk('', 0);
  return rows;
}

/** A readable name for an unnamed simulation object: "Bulb", "Box", "Label". */
function simKindName(e: SimEntity) {
  const kind = e.kind === 'prefab' && e.prefab ? e.prefab : e.kind;
  return kind.charAt(0).toUpperCase() + kind.replace(/([A-Z])/g, ' $1').slice(1).toLowerCase();
}

