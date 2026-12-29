"use client";
import {
  Component,
  Suspense,
  useState,
  useMemo,
  useRef,
  useEffect,
  type ReactNode,
} from "react";
import {
  Canvas,
  useFrame,
  useLoader,
  useThree,
  type RootState,
} from "@react-three/fiber";
import { OrbitControls } from "@react-three/drei";
import { BrandLogo } from "../../../components/brand-logo";
import { withSpecularGlossiness } from "../../../lib/gltf-specular";
import {
  useXRKit,
  XRExportRoot,
  XRStage,
  type XRPanelExtra,
} from "../../../components/xr/xr-kit";
import { XRButtons, XROverlay } from "../../../components/xr/xr-buttons";
import { useXRMode } from "../../../components/xr/xr-context";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { DRACOLoader } from "three/examples/jsm/loaders/DRACOLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import {
  Box3,
  CatmullRomCurve3,
  Vector3,
  Spherical,
  MathUtils,
  MOUSE,
  TOUCH,
} from "three";
import { clone } from "three/examples/jsm/utils/SkeletonUtils.js";
import {
  Minimize,
  Plus,
  Minus,
  ChevronLeft,
  ChevronRight,
  Eye,
  EyeOff,
  List,
  Maximize,
  RotateCcw,
  X,
} from "lucide-react";
import { SceneLabel } from "../../../components/scene-label";
import { ListenButton } from "../../../components/listen-button";

type Pin = {
  label: string;
  position: { x: number; y: number; z: number };
  translations: Record<string, { title: string; body: string }>;
};
export type Props = {
  url: string;
  title: string;
  pins: Pin[];
  source: string;
  unavailable: boolean;
};
const panel =
  "rounded-2xl border border-hairline bg-white/95 shadow-lg backdrop-blur";
const button =
  "inline-flex size-10 shrink-0 items-center justify-center rounded-xl hover:bg-deeper hover:text-brand disabled:opacity-40";

class Boundary extends Component<{
  children: ReactNode;
  retry: () => void;
  fail: () => void;
}> {
  override componentDidCatch(error: unknown) {
    console.error('[viewer] could not display the model:', error);
    this.props.fail();
  }
  override state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  override render() {
    return this.state.failed ? (
      <div
        role="alert"
        className="grid h-full place-content-center text-center"
      >
        Could not display this model.
        <button className="text-brand" onClick={this.props.retry}>
          Reload viewer
        </button>
      </div>
    ) : (
      this.props.children
    );
  }
}

const draco = new DRACOLoader().setDecoderPath(
  "https://www.gstatic.com/draco/versioned/decoders/1.5.5/",
);
type Orbit = { target: Vector3; update: () => void };
const origin = new Vector3();
function adjustCamera(state: RootState | null, key: string) {
  if (!state) return;
  const { camera, controls: live } = state.get();
  const controls = live as unknown as Orbit | null;
  const pivot = controls?.target ?? origin;
  const angle = new Spherical().setFromVector3(
    camera.position.clone().sub(pivot),
  );
  switch (key) {
    case "ArrowLeft":
      angle.theta -= Math.PI / 12;
      break;
    case "ArrowRight":
      angle.theta += Math.PI / 12;
      break;
    case "ArrowUp":
      angle.phi -= Math.PI / 12;
      break;
    case "ArrowDown":
      angle.phi += Math.PI / 12;
      break;
    case "+":
    case "=":
      angle.radius /= 1.18;
      break;
    case "-":
      angle.radius *= 1.18;
      break;
    default:
      return;
  }
  angle.radius = MathUtils.clamp(angle.radius, 0.3, 18);
  angle.phi = MathUtils.clamp(angle.phi, 0.01, Math.PI - 0.01);
  camera.position.setFromSpherical(angle).add(pivot);
  camera.lookAt(pivot);
  controls?.update();
}

const FLY_SECONDS = 1.2;
function easeInOutCubic(t: number) {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}
/** Flies the camera round to the selected marker's side of the model, as the 3D Playground viewer
 * does: a gentle raised arc that ends slightly above the marker's side, at the fitted viewing
 * distance and still looking at the model's centre. The controls are locked while it flies.
 */
function CameraFocus({
  focus,
  distance,
  reset,
}: {
  focus?: Pin["position"];
  distance: number;
  reset: number;
}) {
  const camera = useThree((s) => s.camera);
  const controls = useThree((s) => s.controls) as unknown as
    | (Orbit & { enabled: boolean })
    | null;
  const flight = useRef<{
    curve: CatmullRomCurve3;
    lookFrom: Vector3;
    t: number;
  } | null>(null);
  const x = focus?.x,
    y = focus?.y,
    z = focus?.z;
  useEffect(() => {
    if (!controls || x === undefined || y === undefined || z === undefined)
      return;
    // Only the horizontal direction toward the marker, so markers on top of the model do not put
    // the camera overhead.
    const dir = new Vector3(x, 0, z);
    if (dir.lengthSq() < 1e-6) dir.set(0, 0, 1);
    dir.normalize();
    const to = new Vector3(dir.x, 0.24, dir.z).setLength(distance);
    const from = camera.position.clone();
    const mid = from.clone().lerp(to, 0.5);
    mid.y += distance * 0.1;
    flight.current = {
      curve: new CatmullRomCurve3([from, mid, to]),
      lookFrom: controls.target.clone(),
      t: 0,
    };
    controls.enabled = false;
    return () => {
      flight.current = null;
      controls.enabled = true;
    };
    // distance is read at take-off only; a resize mid-flight should not restart it.
  }, [camera, controls, x, y, z, reset]);
  useFrame((_, delta) => {
    const f = flight.current;
    if (!f || !controls) return;
    f.t = Math.min(1, f.t + delta / FLY_SECONDS);
    const e = easeInOutCubic(f.t);
    camera.position.copy(f.curve.getPoint(e));
    controls.target.lerpVectors(f.lookFrom, origin, e);
    camera.lookAt(controls.target);
    controls.update();
    if (f.t >= 1) {
      flight.current = null;
      controls.enabled = true;
    }
  });
  return null;
}

function languageName(code: string) {
  try {
    return new Intl.DisplayNames([code], { type: "language" }).of(code) ?? code;
  } catch {
    return code.toUpperCase();
  }
}

function Scene({
  progress,
  url,
  pins,
  active,
  select,
  ready,
  reset,
  focus,
}: {
  focus?: Pin["position"];
  url: string;
  pins: Pin[];
  active: number;
  select: (i: number) => void;
  progress: (percent: number) => void;
  ready: (v: boolean) => void;
  reset: number;
}) {
  const { scene } = useLoader(
    GLTFLoader,
    url,
    (loader) => {
      withSpecularGlossiness(loader).setDRACOLoader(draco).setMeshoptDecoder(MeshoptDecoder);
    },
    (event) => {
      if (event.total > 0)
        progress(Math.min(100, Math.floor((100 * event.loaded) / event.total)));
    },
  );
  const camera = useThree((s) => s.camera);
  const inXR = useXRMode().mode !== "none";
  const orbit = useRef<React.ComponentRef<typeof OrbitControls>>(null);
  const aspect = useThree((s) => s.size.width / s.size.height);
  const object = useMemo(() => {
    const root = clone(scene);
    const box = new Box3().setFromObject(root);
    const size = box.getSize(new Vector3());
    const scale = 2 / (Math.max(size.x, size.y, size.z) || 1);
    root.scale.multiplyScalar(scale);
    root.position.sub(box.getCenter(new Vector3())).multiplyScalar(scale);
    return root;
  }, [scene]);
  useEffect(() => {
    ready(true);
  }, [ready]);
  const previousFit = useRef<{ reset: number; distance: number } | null>(null);
  const distance = 3.7 / Math.min(1, aspect * 1.12);
  useEffect(() => {
    const last = previousFit.current;
    const pivot = orbit.current?.target ?? origin;
    if (last && last.reset === reset) {
      camera.position
        .sub(pivot)
        .multiplyScalar(distance / last.distance)
        .add(pivot);
    } else {
      orbit.current?.target.set(0, 0, 0);
      camera.position.set(0, 0.35, distance);
    }
    previousFit.current = { reset, distance };
    camera.lookAt(pivot);
  }, [camera, distance, reset]);
  return (
    <>
      <ambientLight intensity={1.4} />
      <directionalLight position={[4, 5, 3]} intensity={2.1} />
      <directionalLight position={[-3, 2, -4]} intensity={1.2} />
      <primitive object={object} />
      <OrbitControls
        key={reset}
        makeDefault
        ref={orbit}
        enablePan
        screenSpacePanning
        mouseButtons={{
          LEFT: MOUSE.ROTATE,
          MIDDLE: MOUSE.PAN,
          RIGHT: MOUSE.PAN,
        }}
        touches={{ ONE: TOUCH.ROTATE, TWO: TOUCH.DOLLY_PAN }}
        minDistance={0.3}
        maxDistance={18}
        enabled={!inXR}
      />
      {!inXR && <CameraFocus focus={focus} distance={distance} reset={reset} />}
      {pins.map(({ position: p, label }, i) => (
        <SceneLabel
          key={i}
          position={new Vector3(p.x, p.y, p.z)}
          xr={{ text: active === i ? `${i + 1}  ${label}` : String(i + 1), active: active === i, onSelect: () => select(i) }}
        >
          <button
            title={label}
            aria-label={`Marker ${i + 1}: ${label}`}
            aria-pressed={active === i}
            onClick={() => select(i)}
            className={`grid size-8 place-items-center rounded-full border-2 border-white text-sm font-bold text-white shadow-lg transition hover:scale-110 ${active === i ? "bg-brand ring-4 ring-blue-300" : "bg-slate-900/80"}`}
          >
            {i + 1}
          </button>
        </SceneLabel>
      ))}
    </>
  );
}
export default function Viewer({
  url,
  title,
  pins,
  source,
  unavailable,
  close,
  retry,
  status,
}: Props & {
  close: () => void;
  retry: () => void;
  /** Reports download progress so the host can keep one loader on screen from open to ready. */
  status: (s: { percent?: number; done: boolean }) => void;
}) {
  const three = useRef<RootState | null>(null);
  const tour = useRef<HTMLButtonElement>(null);
  const [full, expand] = useState(false);
  useEffect(() => {
    const sync = () => expand(!!document.fullscreenElement);
    document.addEventListener("fullscreenchange", sync);
    return () => document.removeEventListener("fullscreenchange", sync);
  }, []);
  useEffect(() => () => useLoader.clear(GLTFLoader, url), [url]);
  const [active, setActive] = useState(-1),
    [visible, show] = useState(true),
    [open, toggle] = useState(false),
    [percent, progress] = useState<number>(),
    [loaded, ready] = useState(false),
    [failed, setFailed] = useState(false),
    [reset, refit] = useState(0);
  useEffect(() => {
    status({ percent, done: loaded || failed });
  }, [status, percent, loaded, failed]);
  const listToggle = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!open) return;
    const panel = list.current!;
    const trigger = listToggle.current;
    const activeRow = panel.querySelector<HTMLElement>('[aria-current="step"]');
    (activeRow ?? panel.querySelector("button"))?.focus({
      preventScroll: true,
    });
    activeRow?.scrollIntoView({ block: "nearest" });
    function dismiss(event: PointerEvent) {
      if (
        !panel.contains(event.target as Node) &&
        !trigger?.contains(event.target as Node)
      )
        toggle(false);
    }
    function escape(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      event.preventDefault();
      toggle(false);
      trigger?.focus({ preventScroll: true });
    }
    document.addEventListener("pointerdown", dismiss, true);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", dismiss, true);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);
  function closeList() {
    toggle(false);
    listToggle.current?.focus({ preventScroll: true });
  }
  const languages = Array.from(
    new Set(pins.flatMap((p) => Object.keys(p.translations))),
  );
  const [lang, language] = useState(
    languages.includes("en") ? "en" : languages[0] || source,
  );
  const copy = (p: Pin) =>
    p.translations[lang] ||
    p.translations[source] ||
    Object.values(p.translations)[0];
  const current = pins[active];
  const translatedPins = useMemo(
    () =>
      pins.map((pin) => ({
        ...pin,
        label: pin.translations[lang]?.title || pin.label,
      })),
    [lang, pins],
  );
  const currentLang = current?.translations[lang]
    ? lang
    : current?.translations[source]
      ? source
      : Object.keys(current?.translations ?? {})[0];
  function select(i: number) {
    setActive(i);
    show(true);
    toggle(false);
  }
  const xr = useXRKit("model");
  // In VR the open marker's note shows on the floating panel.
  const xrPanel: XRPanelExtra | null = pins.length
    ? {
        version: [active, lang, visible],
        build: (b) => {
          if (current) {
            b.title(`${active + 1}. ${copy(current)?.title || current.label}`);
            if (copy(current)?.body) b.text(copy(current)!.body, { lines: 9 });
          } else b.text("Select a numbered marker to read about it.");
          b.buttons([
            { label: "Previous", act: () => step(-1) },
            { label: visible ? "Hide markers" : "Show markers", act: () => show(!visible) },
            { label: "Next", act: () => step(1), active: true },
          ]);
        },
      }
    : null;
  function step(d: number) {
    select(
      active < 0
        ? d > 0
          ? 0
          : pins.length - 1
        : (active + d + pins.length) % pins.length,
    );
  }
  return (
    <div
      data-expanded={full}
      className={`relative isolate overflow-hidden bg-[radial-gradient(ellipse_at_center,#fff,#e5ebf6)] text-ink ${full ? "h-dvh w-screen" : "h-[86dvh] w-[94vw] max-w-6xl rounded-3xl"}`}
    >
      <div
        role="group"
        aria-label={`3D view of ${title}`}
        aria-describedby="viewer-instructions"
        tabIndex={loaded ? 0 : -1}
        onKeyDown={(event) => {
          if (
            event.target !== event.currentTarget ||
            event.ctrlKey ||
            event.altKey ||
            event.metaKey
          )
            return;
          if (
            [
              "ArrowLeft",
              "ArrowRight",
              "ArrowUp",
              "ArrowDown",
              "+",
              "=",
              "-",
            ].includes(event.key)
          ) {
            event.preventDefault();
            adjustCamera(three.current, event.key);
          }
        }}
        className={
          "peer focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand " +
          (current
            ? "h-full max-sm:h-[72%] [@media(max-width:640px)_and_(orientation:portrait)]:pt-32 [@media(max-width:640px)_and_(orientation:portrait)]:!h-[calc(100%-min(26dvh,18rem)-5rem)] [@media(max-height:500px)_and_(orientation:landscape)]:w-[56%] [@media(max-height:500px)_and_(orientation:landscape)]:pt-16 [@media(max-height:500px)_and_(orientation:landscape)]:!h-full"
            : "h-full")
        }
      >
        <Boundary retry={retry} fail={() => setFailed(true)}>
          <Canvas
            onCreated={(state) => {
              three.current = state;
            }}
            camera={{ fov: 42, position: [0, 0.35, 3.7] }}
            dpr={[1, 2]}
          >
            <XRStage kit={xr} panel={xrPanel}>
            <Suspense fallback={null}>
              <XRExportRoot kit={xr}>
              <Scene
                url={url}
                ready={ready}
                progress={progress}
                pins={visible ? translatedPins : []}
                active={active}
                select={select}
                reset={reset}
                focus={current?.position}
              />
              </XRExportRoot>
            </Suspense>
            </XRStage>
          </Canvas>
        </Boundary>
      </div>
      <XROverlay kit={xr} />
      <p
        id="viewer-instructions"
        className="sr-only pointer-events-none z-20 lg:peer-focus-visible:not-sr-only lg:peer-focus-visible:!absolute lg:peer-focus-visible:left-6 lg:peer-focus-visible:top-40 lg:peer-focus-visible:max-w-48 lg:peer-focus-visible:rounded-xl lg:peer-focus-visible:bg-white lg:peer-focus-visible:p-3 lg:peer-focus-visible:text-sm"
      >
        Use arrow keys to rotate and plus or minus to zoom. Drag to rotate. Drag
        with the middle or right mouse button or two fingers to pan. Scroll or
        pinch to zoom.
      </p>
      {loaded && (
        <div
          className={
            panel +
            " absolute bottom-5 left-6 z-20 hidden items-center p-1 lg:flex"
          }
        >
          <button
            type="button"
            className={button}
            aria-label="Zoom out"
            title="Zoom out (−)"
            onClick={() => adjustCamera(three.current, "-")}
          >
            <Minus size={18} />
          </button>
          <button
            type="button"
            className={button}
            aria-label="Zoom in"
            title="Zoom in (+)"
            onClick={() => adjustCamera(three.current, "+")}
          >
            <Plus size={18} />
          </button>
        </div>
      )}
      <header className="absolute inset-x-3 top-3 z-20 flex items-start justify-between gap-2 max-[420px]:flex-col sm:inset-x-6 sm:top-6">
        <div
          className={
            panel + " flex min-w-0 max-w-full items-center gap-2 px-3 py-1.5"
          }
        >
          <BrandLogo size={32} className="shrink-0" />
          <div className="min-w-0">
            <div className="text-xs font-semibold text-brand">LessonCloud</div>
            <h2 title={title} className="truncate font-semibold">
              {title}
            </h2>
          </div>
        </div>
        <div className={panel + " flex items-center p-1.5 max-[420px]:self-end"}>
          {loaded && <XRButtons kit={xr} compact className="mr-1" />}
          <button
            title={visible ? "Hide markers" : "Show markers"}
            aria-label="Markers"
            disabled={!pins.length}
            aria-pressed={visible}
            className={button}
            onClick={() => show(!visible)}
          >
            {visible ? <Eye size={19} /> : <EyeOff size={19} />}
          </button>
          <button
            title="Reset view"
            className={button}
            onClick={() => refit(reset + 1)}
          >
            <RotateCcw size={18} />
          </button>
          <button
            title={full ? "Exit fullscreen" : "Fullscreen"}
            className={button}
            onClick={async (e) => {
              if (document.fullscreenElement) {
                await document.exitFullscreen();
                return;
              }
              if (full) {
                expand(false);
                return;
              }
              const stage = e.currentTarget.closest("header")?.parentElement;
              try {
                if (stage?.requestFullscreen) await stage.requestFullscreen();
                else expand(true);
              } catch {
                expand(true);
              }
            }}
          >
            {full ? <Minimize size={18} /> : <Maximize size={18} />}
          </button>
          <button className={button} aria-label="Close viewer" onClick={close}>
            <X size={20} />
          </button>
        </div>
      </header>
      <div role="status" className="sr-only" lang={currentLang}>
        {current &&
          `${active + 1} / ${pins.length}. ${copy(current)?.title || current.label}. ${copy(current)?.body || ""}`}
      </div>
      {loaded && pins.length > 0 && (
        <button
          className={
            panel +
            " absolute left-3 top-20 max-[420px]:!px-3 z-20 flex items-center gap-2 px-4 py-3 text-sm font-semibold sm:left-6 sm:top-24"
          }
          ref={listToggle}
          aria-expanded={open}
          aria-label={`Annotations · ${pins.length}`}
          onClick={() => toggle(!open)}
        >
          <List size={18} />
          <span className="max-[420px]:hidden">Annotations ·</span>{" "}
          {pins.length}
        </button>
      )}
      {loaded && (
        <div className="absolute inset-x-3 bottom-3 z-20 mx-auto flex max-w-lg flex-col items-center gap-2 sm:bottom-5">
          {current && (
            <article
              lang={currentLang}
              dir="auto"
              key={active}
              tabIndex={0}
              className={
                panel +
                " max-h-[26dvh] w-full overflow-auto break-words p-4 [@media(max-height:500px)_and_(orientation:landscape)]:max-w-[44vw] [@media(max-height:500px)_and_(orientation:landscape)]:self-end"
              }
            >
              <button
                className="float-right -mr-2 -mt-2 grid size-10 place-items-center"
                aria-label="Close annotation"
                onClick={() => {
                  setActive(-1);
                  tour.current?.focus();
                }}
              >
                <X size={18} />
              </button>
              <h2 className="font-semibold text-brand">
                {copy(current)?.title || current.label}
              </h2>
              <p className="mt-2 whitespace-pre-line text-sm leading-relaxed">
                {copy(current)?.body}
              </p>
              <ListenButton
                label
                className="mt-2"
                text={`${copy(current)?.title || current.label}. ${copy(current)?.body ?? ""}`}
                language={currentLang}
              />
            </article>
          )}
          <div
            className={
              panel +
              " flex max-w-full items-center gap-1 p-1.5 text-sm font-semibold" +
              (languages.length > 1 ? " max-[540px]:self-start" : "")
            }
          >
            {pins.length ? (
              <>
                <button
                  className={button}
                  aria-label="Previous marker"
                  onClick={() => step(-1)}
                >
                  <ChevronLeft />
                </button>
                <button
                  ref={tour}
                  aria-label={
                    current
                      ? `${active + 1} / ${pins.length}, next marker`
                      : "Start tour"
                  }
                  className="whitespace-nowrap rounded-xl bg-brand px-3 py-2.5 text-white"
                  onClick={() => step(1)}
                >
                  {current ? `${active + 1} / ${pins.length}` : "Start tour"}
                </button>
                <button
                  className={button}
                  aria-label="Next marker"
                  onClick={() => step(1)}
                >
                  <ChevronRight />
                </button>
              </>
            ) : (
              <span className="px-3 py-1">
                {unavailable
                  ? "Annotations unavailable"
                  : "Drag to rotate · Middle-drag or two fingers to pan · Scroll or pinch to zoom"}
              </span>
            )}
          </div>
        </div>
      )}
      {loaded && pins.length > 0 && languages.length > 1 && (
        <select
          aria-label="Annotation language"
          className={
            panel +
            " absolute bottom-3 right-3 z-20 h-[54px] max-w-[min(9rem,calc(100%-224px))] px-3 text-sm font-semibold sm:bottom-5 sm:right-6"
          }
          value={lang}
          onChange={(e) => language(e.target.value)}
        >
          {languages.map((code) => (
            <option key={code} value={code}>
              {languageName(code)}
            </option>
          ))}
        </select>
      )}
      {open && (
        <aside
          ref={list}
          aria-label="Annotations"
          className="absolute left-3 top-20 z-30 flex max-h-[calc(100%-9rem)] w-80 max-w-[calc(100%-1.5rem)] flex-col overflow-hidden rounded-2xl border border-white/80 bg-white/70 text-ink shadow-xl backdrop-blur-xl backdrop-saturate-150 max-[420px]:top-32 max-[420px]:max-h-[calc(100%-13rem)] sm:left-6 sm:top-24 sm:max-h-[calc(100%-11rem)]"
        >
          <div className="flex shrink-0 items-center justify-between border-b border-white/70 px-4 py-2">
            <h2 className="text-lg font-semibold">Annotations</h2>
            <button
              aria-label="Close list"
              className={button}
              onClick={closeList}
            >
              <X size={19} />
            </button>
          </div>
          <div className="min-h-0 overflow-y-auto overscroll-contain p-2">
            {pins.map((p, i) => (
              <button
                key={i}
                aria-current={active === i ? "step" : undefined}
                className={`flex w-full items-center gap-3 rounded-xl p-3 text-left text-sm hover:bg-deeper ${active === i ? "bg-blue-50 text-brand" : ""}`}
                onClick={() => {
                  select(i);
                  listToggle.current?.focus({ preventScroll: true });
                }}
              >
                <span className="grid size-7 shrink-0 place-items-center rounded-full bg-brand text-white">
                  {i + 1}
                </span>
                <span
                  className="min-w-0 break-words"
                  dir="auto"
                  lang={p.translations[lang] ? lang : source}
                >
                  {copy(p)?.title || p.label}
                </span>
              </button>
            ))}
          </div>
        </aside>
      )}
    </div>
  );
}
