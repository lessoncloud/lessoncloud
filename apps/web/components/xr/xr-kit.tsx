'use client';
/**
 * VR and AR for any LessonCloud 3D view. A viewer calls `useXRKit()` outside its canvas, wraps the
 * canvas content in `<XRStage kit>` and shows `<XRButtons kit>` over the canvas.
 *
 * - VR (Quest, Pico, Vision Pro, Android Cardboard): the content is placed in front of the viewer on
 *   a floor; controllers, hands or gaze select labels and panel buttons; thumbsticks walk and turn.
 * - Cardboard on phones without WebXR VR (iPhone): split-screen stereo moved by the motion sensor,
 *   selected by looking at something for a moment or by tapping the screen.
 * - AR (Android with ARCore, Quest passthrough): a ring follows the real floor or table, a tap places
 *   the content there, and buttons rotate, resize or move it.
 * - iPhone and iPad AR: the content is exported to USDZ and opened in Apple's AR viewer.
 */
import { createXRStore, useXRHitTest, useXRInputSourceEvent, XR, XROrigin, TeleportTarget, useXRControllerLocomotion } from '@react-three/xr';
import { useFrame, useThree } from '@react-three/fiber';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { StereoEffect } from 'three/examples/jsm/effects/StereoEffect.js';
import * as T from 'three';
import { shadowTexture } from './canvas-text';
import { XRModeContext, type XRMode } from './xr-context';
import { detectXRSupport, NO_SUPPORT, type XRSupport } from './xr-support';
import { XRPanel, type PanelBuilder } from './xr-panel';

export type XRSize = 'table' | 'real';
type Kind = 'model' | 'scene';

export type XRKit = ReturnType<typeof useXRKit>;

/** Where the AR controls go: a page element the browser keeps on top of the camera view. */
function overlayRoot() {
  let el = document.getElementById('lc-xr-overlay');
  if (!el) {
    el = document.createElement('div');
    el.id = 'lc-xr-overlay';
    el.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:2147483000;display:none;';
    document.body.appendChild(el);
  }
  return el;
}

function track(event: string, kind: Kind) {
  try {
    window.dispatchEvent(new CustomEvent('lc:xr', { detail: { event, kind } }));
  } catch {
    /* usage counts are best effort */
  }
}

export function useXRKit(kind: Kind) {
  const [support, setSupport] = useState<XRSupport>(NO_SUPPORT);
  /** False until the device has been asked what it can do. */
  const [checked, setChecked] = useState(false);
  const [mode, setMode] = useState<XRMode>('none');
  const [size, setSize] = useState<XRSize>('table');
  const [placed, setPlaced] = useState(false);
  const [overlay, setOverlay] = useState(false);
  const [spin, setSpin] = useState(0);
  const [zoom, setZoom] = useState(1);
  const [busy, setBusy] = useState(false);
  const exportRoot = useRef<T.Object3D | null>(null);
  /** The iPhone AR file, when it was made before the tap. */
  const prepared = useRef<{ url: string; size: XRSize } | null>(null);

  const store = useMemo(() => {
    if (typeof window === 'undefined') return null;
    return createXRStore({
      offerSession: false,
      // The library's own emulator gives way to desktop Chrome's (empty) WebXR and loads a second
      // copy of three.js. To try VR on a laptop, use Meta's Immersive Web Emulator extension.
      emulate: false,
      hitTest: true,
      handTracking: true,
      anchors: false,
      layers: false,
      domOverlay: overlayRoot(),
      foveation: 1,
    });
  }, []);

  useEffect(() => {
    let alive = true;
    const check = () => detectXRSupport().then((s) => {
        if (!alive) return;
        setSupport(s);
        setChecked(true);
      });
    check();
    // Emulator extensions can install WebXR a moment after the page loads.
    const t = setTimeout(check, 1500);
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, []);

  useEffect(() => {
    if (!store) return;
    return store.onSessionEnd(() => {
      setMode('none');
      setPlaced(false);
      overlayRoot().style.display = 'none';
    });
  }, [store]);

  const reset = () => {
    setPlaced(false);
    setSpin(0);
    setZoom(1);
  };

  /** Starts VR. Call it inside a tap; false when the device or the person refused. */
  const enterVR = useCallback(async (): Promise<boolean> => {
    reset();
    if (store && support.vr) {
      const session = await store.enterVR().catch(() => undefined);
      if (session) {
        setMode('vr');
        track('vr', kind);
        return true;
      }
    }
    if (!support.cardboard && !support.vr) return false;
    // Cardboard without WebXR: full screen, landscape, motion sensor.
    const D = DeviceOrientationEvent as unknown as { requestPermission?: () => Promise<string> };
    if (typeof D.requestPermission === 'function') {
      const ok = await D.requestPermission().catch(() => 'denied');
      if (ok !== 'granted') return false;
    }
    // Full screen and landscape are best effort: some browsers refuse or never answer.
    const o = screen.orientation as ScreenOrientation & { lock?: (o: string) => Promise<void> };
    void document.documentElement
      .requestFullscreen?.()
      .then(() => o?.lock?.('landscape'))
      .catch(() => undefined);
    setMode('cardboard');
    track('cardboard', kind);
    return true;
  }, [store, support, kind]);

  /** Makes the iPhone AR file ahead of the tap, so the tap opens it at once. */
  const prepareAR = useCallback(async () => {
    if (support.ar || !support.quickLook || !exportRoot.current) return;
    const url = await makeUsdz(exportRoot.current, size);
    if (prepared.current) URL.revokeObjectURL(prepared.current.url);
    prepared.current = { url, size };
  }, [support, size]);
  useEffect(
    () => () => {
      if (prepared.current) URL.revokeObjectURL(prepared.current.url);
      prepared.current = null;
    },
    [],
  );

  /** Starts AR. Call it inside a tap; false when the device or the person refused. */
  const enterAR = useCallback(async (): Promise<boolean> => {
    reset();
    if (store && support.ar) {
      const root = overlayRoot();
      root.style.display = 'block';
      const session = await store.enterAR().catch(() => undefined);
      if (session) {
        setOverlay(!!(session as XRSession & { domOverlayState?: unknown }).domOverlayState);
        setMode('ar');
        track('ar', kind);
        return true;
      }
      root.style.display = 'none';
    }
    if (support.quickLook && exportRoot.current) {
      const ready = prepared.current;
      if (ready?.size === size) {
        prepared.current = null;
        openQuickLook(ready.url);
        track('quicklook', kind);
        return true;
      }
      setBusy(true);
      try {
        openQuickLook(await makeUsdz(exportRoot.current, size));
        track('quicklook', kind);
        return true;
      } finally {
        setBusy(false);
      }
    }
    return false;
  }, [store, support, size, kind]);

  const exit = useCallback(async () => {
    const session = store?.getState().session;
    if (session) await session.end().catch(() => undefined);
    if (document.fullscreenElement) await document.exitFullscreen().catch(() => undefined);
    (screen.orientation as ScreenOrientation & { unlock?: () => void })?.unlock?.();
    setMode('none');
    setPlaced(false);
    overlayRoot().style.display = 'none';
  }, [store]);

  return {
    kind,
    store,
    support,
    checked,
    mode,
    size,
    setSize,
    placed,
    setPlaced,
    overlay,
    spin,
    turn: (deg: number) => setSpin((s) => s + (deg * Math.PI) / 180),
    zoom,
    scaleBy: (f: number) => setZoom((z) => Math.min(4, Math.max(0.25, z * f))),
    busy,
    exportRoot,
    enterVR,
    enterAR,
    prepareAR,
    exit,
  };
}

/** What a viewer can add to the floating VR panel: sim controls, the tour step and so on. */
export type XRPanelExtra = { build: (b: PanelBuilder) => void; version: unknown; liveMs?: number };

const KitContext = createContext<XRKit | null>(null);
export const useXRKitContext = () => useContext(KitContext);

const box = new T.Box3();
const tmp = new T.Box3();

/** The bounding box of real content, leaving out labels, panels, grids and helpers. */
function contentBox(root: T.Object3D) {
  box.makeEmpty();
  root.updateWorldMatrix(true, true);
  root.traverse((o) => {
    if (o.userData?.xrIgnore) return;
    let skip = false;
    for (let p: T.Object3D | null = o; p && p !== root; p = p.parent) if (p.userData?.xrIgnore) skip = true;
    if (skip) return;
    const mesh = o as T.Mesh;
    if (!mesh.isMesh || !mesh.geometry || !mesh.visible) return;
    if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
    tmp.copy(mesh.geometry.boundingBox!).applyMatrix4(mesh.matrixWorld);
    box.union(tmp);
  });
  return box;
}

/**
 * Wraps a viewer's 3D content. Outside VR/AR it renders the content unchanged; inside, it places
 * and scales it for the room, adds a floor and the toolbar panel, and tells labels to draw in 3D.
 */
export function XRStage({ kit, children, panel }: { kit: XRKit; children: ReactNode; panel?: XRPanelExtra | null }) {
  const holder = useRef<T.Group>(null);
  const inner = useRef<T.Group>(null);
  const [cardboardCam, setCardboardCam] = useState<T.Camera | null>(null);
  const [fit, setFit] = useState<{ scale: number; center: T.Vector3; bottom: number; height: number } | null>(null);
  const { mode } = kit;

  // Measure the content once on entering, at its own scale.
  useEffect(() => {
    if (mode === 'none' || !inner.current) {
      setFit(null);
      return;
    }
    const measure = () => {
      if (!inner.current) return;
      inner.current.position.set(0, 0, 0);
      inner.current.scale.setScalar(1);
      holder.current?.position.set(0, 0, 0);
      holder.current?.rotation.set(0, 0, 0);
      holder.current?.scale.setScalar(1);
      const b = contentBox(inner.current);
      if (b.isEmpty()) return;
      const s = b.getSize(new T.Vector3());
      const largest = Math.max(s.x, s.y, s.z) || 1;
      const real = kit.size === 'real' && mode === 'ar';
      const target = mode === 'ar' ? (kit.kind === 'model' ? 0.45 : 0.8) : kit.kind === 'model' ? 0.9 : 2.6;
      const scale = real ? 1 : target / largest;
      setFit({ scale, center: b.getCenter(new T.Vector3()), bottom: b.min.y, height: s.y });
    };
    measure();
    // Models still loading: try again shortly.
    const t = setTimeout(measure, 600);
    return () => clearTimeout(t);
  }, [mode, kit.size, kit.kind]);

  useFrame(() => {
    const g = holder.current,
      i = inner.current;
    if (!g || !i) return;
    if (mode === 'none' || !fit) {
      g.position.set(0, 0, 0);
      g.rotation.set(0, 0, 0);
      g.scale.setScalar(1);
      i.position.set(0, 0, 0);
      i.scale.setScalar(1);
      return;
    }
    // Inner: centre on the content's footprint, feet on y = 0.
    i.scale.setScalar(fit.scale);
    i.position.set(-fit.center.x * fit.scale, -fit.bottom * fit.scale, -fit.center.z * fit.scale);
    g.scale.setScalar(kit.zoom);
    g.rotation.set(0, kit.spin, 0);
    if (mode === 'ar') return; // AR position comes from where it was placed.
    if (kit.kind === 'model') {
      // A model floats at chest height, about an arm's length away.
      const h = fit.height * fit.scale * kit.zoom;
      g.position.set(0, 1.15 - h / 2, -1.1);
    } else {
      // A flat scene (a circuit on a board) stands at table height; a tall one on the floor.
      const h = fit.height * fit.scale * kit.zoom;
      g.position.set(0, h < 1.1 ? 0.75 : 0, -1.7);
    }
  });

  const inXR = mode === 'vr' || mode === 'ar';
  const context = useMemo(() => ({ mode, camera: mode === 'cardboard' ? cardboardCam : null }), [mode, cardboardCam]);

  const content = (
    <XRModeContext.Provider value={context}>
      <group ref={holder}>
        <group ref={inner}>{children}</group>
      </group>
      {mode === 'ar' && <ARPlacer kit={kit} holder={holder} />}
      {mode === 'ar' && kit.placed && <ContactShadow holder={holder} fit={fit} zoom={kit.zoom} />}
      {(mode === 'vr' || mode === 'cardboard') && <VRRoom />}
      {mode !== 'none' && (mode !== 'ar' || !kit.overlay) && (
        <KitPanel kit={kit} extra={panel} holder={holder} />
      )}
      {mode === 'cardboard' && <CardboardRig onCamera={setCardboardCam} />}
      {(mode === 'vr' || mode === 'ar') && <Origin walk={mode === 'vr'} />}
    </XRModeContext.Provider>
  );

  if (!kit.store) return content;
  return (
    <KitContext.Provider value={kit}>
      <XR store={kit.store}>
        <SceneBackground active={inXR || mode === 'cardboard'} ar={mode === 'ar'} />
        {content}
      </XR>
    </KitContext.Provider>
  );
}

/** In VR a soft sky; in AR nothing, so the room shows through. */
function SceneBackground({ active, ar }: { active: boolean; ar: boolean }) {
  const scene = useThree((s) => s.scene);
  useEffect(() => {
    if (!active) return;
    const before = scene.background;
    scene.background = ar ? null : new T.Color('#dfe6f2');
    return () => {
      scene.background = before;
    };
  }, [active, ar, scene]);
  return null;
}

/** A floor with a grid, which you can also teleport onto. */
function VRRoom() {
  const grid = useMemo(() => {
    const g = new T.GridHelper(20, 40, '#9aa3c0', '#c3c9da');
    g.userData.xrIgnore = true;
    return g;
  }, []);
  return (
    <group userData={{ xrIgnore: true }}>
      <TeleportTarget>
        <mesh rotation-x={-Math.PI / 2} position-y={-0.002} userData={{ xrIgnore: true }}>
          <circleGeometry args={[10, 48]} />
          <meshStandardMaterial color="#eef1f7" />
        </mesh>
      </TeleportTarget>
      <primitive object={grid} />
      <hemisphereLight args={['#ffffff', '#b9c1d6', 0.6]} />
    </group>
  );
}

/**
 * The player's feet. The page's camera moves in here for the session: three.js applies the camera's
 * parent transform to the headset view, so it must not sit inside the content we scale and move.
 */
function Origin({ walk }: { walk: boolean }) {
  const origin = useRef<T.Group>(null);
  const camera = useThree((s) => s.camera);
  useEffect(() => {
    const home = camera.parent;
    origin.current?.add(camera);
    return () => {
      if (home) home.add(camera);
      else camera.removeFromParent();
    };
  }, [camera]);
  return (
    <>
      <XROrigin ref={origin} />
      {walk && <Walk origin={origin} />}
    </>
  );
}

/** Thumbstick walking and snap turning. */
function Walk({ origin }: { origin: React.RefObject<T.Group | null> }) {
  useXRControllerLocomotion(origin, { speed: 1.4 }, { type: 'snap', degrees: 30 });
  return null;
}

/** The floating toolbar: turn, size, exit, plus whatever the viewer adds. */
function KitPanel({ kit, extra, holder }: { kit: XRKit; extra?: XRPanelExtra | null; holder: React.RefObject<T.Group | null> }) {
  const ar = kit.mode === 'ar';
  const group = useRef<T.Group>(null);
  const eye = useMemo(() => new T.Vector3(), []);
  const ahead = useMemo(() => new T.Vector3(), []);
  // Beside the content: right of a model, front-left of a scene. In AR (headsets without an
  // on-screen overlay) above where it was placed, or in front of you until then, facing you.
  useFrame(({ camera }) => {
    const g = group.current,
      h = holder.current;
    if (!g || !h) return;
    if (ar) {
      camera.getWorldPosition(eye);
      if (kit.placed) {
        g.position.copy(h.position).add(ahead.set(0, 0.55 * kit.zoom, 0));
        g.position.y = Math.max(g.position.y, h.position.y + 0.35);
      } else {
        camera.getWorldDirection(ahead).setY(0).normalize().multiplyScalar(0.8);
        g.position.copy(eye).add(ahead).setY(eye.y - 0.25);
      }
      g.lookAt(eye.x, g.position.y, eye.z);
    } else if (kit.kind === 'model') g.position.set(0.85, 1.25, -1.0);
    else g.position.set(-1.0, 1.35, -1.0);
  });
  return (
    <group ref={group} userData={{ xrIgnore: true }}>
      <XRPanel
        version={[kit.spin, kit.zoom, kit.size, kit.placed, extra?.version]}
        liveMs={extra?.liveMs}
        width={ar ? 0.42 : 0.6}
        position={[0, 0, 0]}
        rotation={kit.kind === 'model' && !ar ? [0, -0.5, 0] : kit.kind === 'scene' && !ar ? [0, 0.45, 0] : undefined}
        build={(b) => {
          if (ar && !kit.placed) {
            b.text('Point at the floor or a table, then press the trigger or pinch to place.', { bold: true, color: '#161b2e' });
            b.buttons([{ label: 'Exit', act: () => void kit.exit(), active: true }]);
            return;
          }
          b.buttons([
            { label: '⟲', act: () => kit.turn(-30) },
            { label: '⟳', act: () => kit.turn(30) },
            { label: '−', act: () => kit.scaleBy(0.8) },
            { label: '+', act: () => kit.scaleBy(1.25) },
            { label: 'Exit', act: () => void kit.exit(), active: true },
          ]);
          if (ar)
            b.buttons([
              { label: 'Table size', act: () => kit.setSize('table'), active: kit.size === 'table' },
              { label: 'Real size', act: () => kit.setSize('real'), active: kit.size === 'real' },
              { label: 'Move', act: () => kit.setPlaced(false) },
            ]);
          if (extra) {
            b.divider();
            extra.build(b);
          }
        }}
      />
    </group>
  );
}

const hitMatrix = new T.Matrix4();

/** AR: a ring follows the floor or table in the middle of the view; a tap places the content there. */
function ARPlacer({ kit, holder }: { kit: XRKit; holder: React.RefObject<T.Group | null> }) {
  const ring = useRef<T.Mesh>(null);
  const hit = useRef<T.Vector3 | null>(null);
  const placedRef = useRef(kit.placed);
  placedRef.current = kit.placed;

  useXRHitTest(
    (results, getWorldMatrix) => {
      const first = results[0];
      if (!first || !getWorldMatrix(hitMatrix, first)) {
        hit.current = null;
        return;
      }
      hit.current = (hit.current ?? new T.Vector3()).setFromMatrixPosition(hitMatrix);
    },
    'viewer',
    'plane',
  );

  useXRInputSourceEvent(
    'all',
    'select',
    () => {
      if (placedRef.current || !hit.current || !holder.current) return;
      holder.current.position.copy(hit.current);
      kit.setPlaced(true);
    },
    [kit.setPlaced],
  );

  useFrame(() => {
    const r = ring.current;
    if (!r) return;
    r.visible = !kit.placed && !!hit.current;
    if (hit.current) r.position.copy(hit.current);
    // Until placed, keep the content hidden below the floor so it doesn't block the view.
    if (!kit.placed && holder.current) holder.current.position.set(0, -1000, 0);
  });

  return (
    <mesh ref={ring} rotation-x={-Math.PI / 2} userData={{ xrIgnore: true }}>
      <ringGeometry args={[0.09, 0.12, 40]} />
      <meshBasicMaterial color="#ffffff" transparent opacity={0.9} />
    </mesh>
  );
}

function ContactShadow({ holder, fit, zoom }: { holder: React.RefObject<T.Group | null>; fit: { scale: number } | null; zoom: number }) {
  const mesh = useRef<T.Mesh>(null);
  const tex = useMemo(() => shadowTexture(), []);
  useEffect(() => () => tex.dispose(), [tex]);
  useFrame(() => {
    if (!mesh.current || !holder.current) return;
    mesh.current.position.copy(holder.current.position).setY(holder.current.position.y + 0.002);
  });
  const r = (fit ? 0.35 : 0.3) * zoom;
  return (
    <mesh ref={mesh} rotation-x={-Math.PI / 2} userData={{ xrIgnore: true }}>
      <planeGeometry args={[r * 2, r * 2]} />
      <meshBasicMaterial map={tex} transparent depthWrite={false} />
    </mesh>
  );
}

/**
 * Cardboard without WebXR. Renders the scene twice side by side from a camera turned by the phone's
 * motion sensor. Looking at a label or panel button for a moment selects it; so does a tap.
 */
function CardboardRig({ onCamera }: { onCamera: (c: T.Camera | null) => void }) {
  const { gl, scene, size, set, camera: before } = useThree();
  const camera = useMemo(() => {
    const c = new T.PerspectiveCamera(80, 1, 0.05, 200);
    c.position.set(0, 1.6, 0);
    return c;
  }, []);
  const effect = useMemo(() => {
    const e = new StereoEffect(gl);
    e.setEyeSeparation(0.064);
    return e;
  }, [gl]);
  const orientation = useRef<{ a: number; b: number; g: number } | null>(null);
  // The heading when Cardboard starts counts as "forward", so the content is in front of you.
  const heading = useRef<number | null>(null);
  const reticle = useMemo(() => {
    const ring = new T.Mesh(
      new T.RingGeometry(0.008, 0.012, 32),
      new T.MeshBasicMaterial({ color: '#ffffff', depthTest: false, transparent: true }),
    );
    ring.position.z = -0.6;
    ring.renderOrder = 999;
    return ring;
  }, []);
  const fill = useMemo(() => {
    const ring = new T.Mesh(new T.RingGeometry(0.012, 0.016, 32, 1, 0, 0.001), new T.MeshBasicMaterial({ color: '#7c6cf0', depthTest: false, transparent: true }));
    ring.position.z = -0.6;
    ring.renderOrder = 999;
    return ring;
  }, []);
  const raycaster = useMemo(() => new T.Raycaster(), []);
  const gaze = useRef<{ target: T.Object3D | null; since: number; done: boolean }>({ target: null, since: 0, done: false });

  useEffect(() => {
    // The 3D view covers the whole screen, above the page's own panels, until Cardboard ends.
    const frame = gl.domElement.parentElement?.parentElement;
    const styleBefore = frame?.getAttribute('style') ?? null;
    frame?.setAttribute(
      'style',
      `${styleBefore ?? ''};position:fixed;inset:0;width:100vw;height:100dvh;z-index:2147482999;background:#000;`,
    );
    camera.add(reticle, fill);
    scene.add(camera);
    onCamera(camera);
    const previous = before;
    set((s) => ({ camera: camera as unknown as T.PerspectiveCamera, events: { ...s.events, enabled: false } }));
    const onOrient = (e: DeviceOrientationEvent) => {
      if (e.alpha == null) return;
      if (heading.current == null) heading.current = e.alpha;
      orientation.current = { a: e.alpha - heading.current, b: e.beta ?? 0, g: e.gamma ?? 0 };
    };
    window.addEventListener('deviceorientation', onOrient);
    return () => {
      window.removeEventListener('deviceorientation', onOrient);
      if (frame) {
        if (styleBefore === null) frame.removeAttribute('style');
        else frame.setAttribute('style', styleBefore);
      }
      scene.remove(camera);
      onCamera(null);
      set((s) => ({ camera: previous as T.PerspectiveCamera, events: { ...s.events, enabled: true } }));
      gl.setScissorTest(false);
      gl.setViewport(0, 0, size.width, size.height);
    };
  }, []);

  const pick = useCallback(() => {
    raycaster.setFromCamera(new T.Vector2(0, 0), camera);
    for (const hit of raycaster.intersectObjects(scene.children, true)) {
      for (let o: T.Object3D | null = hit.object; o; o = o.parent) {
        const fn = o.userData?.gaze as ((i: T.Intersection) => void) | undefined;
        if (fn) return { object: o, hit, fn };
      }
    }
    return null;
  }, [camera, raycaster, scene]);

  // A tap anywhere selects what the reticle points at.
  useEffect(() => {
    const onTap = () => {
      const p = pick();
      p?.fn(p.hit);
    };
    gl.domElement.addEventListener('click', onTap);
    return () => gl.domElement.removeEventListener('click', onTap);
  }, [gl, pick]);

  const euler = useMemo(() => new T.Euler(), []);
  const q0 = useMemo(() => new T.Quaternion(-Math.sqrt(0.5), 0, 0, Math.sqrt(0.5)), []);
  const zee = useMemo(() => new T.Vector3(0, 0, 1), []);
  const qs = useMemo(() => new T.Quaternion(), []);

  useFrame(({ clock }) => {
    const o = orientation.current;
    if (o) {
      const D = T.MathUtils.DEG2RAD;
      euler.set(o.b * D, o.a * D, -o.g * D, 'YXZ');
      camera.quaternion.setFromEuler(euler);
      camera.quaternion.multiply(q0);
      const screenAngle = ((screen.orientation?.angle ?? 0) as number) * D;
      camera.quaternion.multiply(qs.setFromAxisAngle(zee, -screenAngle));
    }
    camera.aspect = size.width / 2 / size.height;
    camera.updateProjectionMatrix();

    // Gaze dwell: 1.2 s on the same thing selects it once.
    const p = pick();
    const now = clock.elapsedTime;
    const g = gaze.current;
    if (p?.object !== g.target) gaze.current = { target: p?.object ?? null, since: now, done: false };
    const progress = p && !g.done ? Math.min(1, (now - g.since) / 1.2) : 0;
    fill.geometry.dispose();
    fill.geometry = new T.RingGeometry(0.012, 0.016, 32, 1, Math.PI / 2, Math.max(0.001, progress * Math.PI * 2));
    if (p && !g.done && progress >= 1) {
      g.done = true;
      p.fn(p.hit);
    }

    effect.setSize(size.width, size.height);
    effect.render(scene, camera);
  }, 1);
  return null;
}

/** iPhone/iPad: what's on screen as a USDZ file, for Apple's AR viewer. */
async function makeUsdz(root: T.Object3D, size: XRSize) {
  const { USDZExporter } = await import('three/examples/jsm/exporters/USDZExporter.js');
  const scene = new T.Scene();
  const copy = root.clone(true);
  // Leave out labels, panels and helpers, and make every material one the exporter understands.
  const drop: T.Object3D[] = [];
  copy.traverse((o) => {
    if (o.userData?.xrIgnore || (o as T.Line).isLine || (o as T.Points).isPoints || (o as T.Sprite).isSprite) drop.push(o);
    const mesh = o as T.Mesh;
    if (!mesh.isMesh) return;
    const convert = (m: T.Material) => {
      if ((m as T.MeshStandardMaterial).isMeshStandardMaterial) return m;
      const src = m as T.MeshBasicMaterial & { emissive?: T.Color };
      return new T.MeshStandardMaterial({
        color: src.color ?? new T.Color('#cccccc'),
        map: src.map ?? null,
        transparent: src.transparent,
        opacity: src.opacity,
        emissive: src.emissive,
      });
    };
    mesh.material = Array.isArray(mesh.material) ? mesh.material.map(convert) : convert(mesh.material);
  });
  for (const o of drop) o.parent?.remove(o);
  const b = contentBox(copy);
  const group = new T.Group();
  group.add(copy);
  if (!b.isEmpty()) {
    const s = b.getSize(new T.Vector3());
    const scale = size === 'real' ? 1 : 0.45 / (Math.max(s.x, s.y, s.z) || 1);
    const c = b.getCenter(new T.Vector3());
    copy.position.sub(new T.Vector3(c.x, b.min.y, c.z));
    group.scale.setScalar(scale);
  }
  scene.add(group);
  const data = await new USDZExporter().parseAsync(scene);
  return URL.createObjectURL(new Blob([data as Uint8Array<ArrayBuffer>], { type: 'model/vnd.usdz+zip' }));
}

function openQuickLook(url: string) {
  const a = document.createElement('a');
  a.rel = 'ar';
  a.href = url;
  a.appendChild(document.createElement('img'));
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    a.remove();
    URL.revokeObjectURL(url);
  }, 60_000);
}

/** Lets a viewer mark which object is exported for iPhone AR (its content group). */
export function XRExportRoot({ kit, children }: { kit: XRKit; children: ReactNode }) {
  const ref = useRef<T.Group>(null);
  useEffect(() => {
    kit.exportRoot.current = ref.current;
  });
  return <group ref={ref}>{children}</group>;
}
